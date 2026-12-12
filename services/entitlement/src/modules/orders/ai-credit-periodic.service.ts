import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectDataSource } from "@nestjs/typeorm";
import { In, type DataSource, type EntityManager } from "typeorm";
import type { AiCreditCurrency } from "../../common/ai-credit-policy";
import {
  monthlyProductCodes,
  parseMonthlyPoints,
  periodAt,
  periodicGrantDedupeKey,
  periodicGrantKey,
  planPeriodicGrant,
  planRank,
  type MonthlyPointsTable,
  type PeriodicSubscription,
} from "../../common/ai-credit-periodic";
import type { EntitlementConfig } from "../../config/entitlement.config";
import { OrderEntity } from "../../database/entities/order.entity";
import { OutboxEventEntity } from "../../database/entities/outbox-event.entity";
import { SubscriptionEntity } from "../../database/entities/subscription.entity";
import { enqueuePeriodicAiCreditGrant } from "./ai-credit-outbox";

const logger = new Logger("AiCreditPeriodic");

export interface PeriodicRunResult {
  considered: number;
  enqueued: number;
  skipped: number;
  failed: number;
}

/**
 * One pass: for every subject with an active subscription in a configured product,
 * queue the current month's points once. Safe to run on every instance and as often
 * as you like; the outbox dedupe key makes a repeat a no-op.
 */
export async function runPeriodicAiCreditGrants(
  manager: EntityManager,
  input: { now: Date; monthly: MonthlyPointsTable },
): Promise<PeriodicRunResult> {
  const result: PeriodicRunResult = { considered: 0, enqueued: 0, skipped: 0, failed: 0 };
  const products = monthlyProductCodes(input.monthly);
  if (products.length === 0) return result;

  const rows = await manager.find(SubscriptionEntity, {
    where: { status: "active", productCode: In(products) },
  });
  const nowMs = input.now.getTime();
  const live = rows.filter(
    (row) => row.startsAt.getTime() <= nowMs && (!row.endsAt || row.endsAt.getTime() > nowMs),
  );

  const groups = new Map<string, SubscriptionEntity[]>();
  for (const row of live) {
    const key = `${row.subjectKind}:${row.subjectId}:${row.productCode}`;
    const list = groups.get(key);
    if (list) list.push(row);
    else groups.set(key, [row]);
  }

  for (const group of groups.values()) {
    result.considered += 1;
    try {
      const outcome = await grantForGroup(manager, group, input);
      if (outcome === "enqueued") result.enqueued += 1;
      else result.skipped += 1;
    } catch (err) {
      result.failed += 1;
      logger.error(
        `periodic ai credit failed for ${group[0]?.subjectId ?? "?"}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }
  return result;
}

async function grantForGroup(
  manager: EntityManager,
  group: SubscriptionEntity[],
  input: { now: Date; monthly: MonthlyPointsTable },
): Promise<"enqueued" | "skipped"> {
  // Highest tier wins; a lower tier that is still active must not also grant.
  const ordered = [...group].sort(
    (a, b) =>
      planRank(b.planCode) - planRank(a.planCode) || b.startsAt.getTime() - a.startsAt.getTime(),
  );
  const top = ordered[0];
  if (!top) return "skipped";
  const topPeriod = periodAt(top.startsAt, input.now);
  if (!topPeriod) return "skipped";

  // Upgrade: grant only the difference to what a lower paid tier already granted this period.
  let alreadyGrantedMicro = 0;
  for (const lower of ordered.slice(1)) {
    if (lower.planCode === "trial") continue;
    const lowerPeriod = periodAt(lower.startsAt, input.now);
    if (!lowerPeriod || lowerPeriod.end.getTime() <= topPeriod.start.getTime()) continue;
    const prior = await manager.findOne(OutboxEventEntity, {
      where: {
        dedupeKey: periodicGrantDedupeKey(periodicGrantKey(lower.id, lowerPeriod.start)),
      },
    });
    const amount = prior?.payload?.amountMicro;
    if (prior?.payload?.kind === "subscription" && typeof amount === "number") {
      alreadyGrantedMicro += amount;
    }
  }

  const planned = planPeriodicGrant({
    subscription: toPeriodic(top),
    now: input.now,
    monthly: input.monthly,
    currency: await sourceCurrency(manager, top.sourceRef),
    alreadyGrantedMicro,
  });
  if (!planned.ok) return "skipped";
  const queued = await enqueuePeriodicAiCreditGrant(manager, planned.dedupeKey, planned.payload);
  return queued ? "enqueued" : "skipped";
}

function toPeriodic(row: SubscriptionEntity): PeriodicSubscription {
  return {
    id: row.id,
    subjectKind: row.subjectKind,
    subjectId: row.subjectId,
    productCode: row.productCode,
    planCode: row.planCode,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
  };
}

/** Wallets are single-currency, so a grant follows the currency the member paid in. */
async function sourceCurrency(
  manager: EntityManager,
  orderId: string | null,
): Promise<AiCreditCurrency> {
  if (!orderId) return "USD";
  const order = await manager.findOne(OrderEntity, { where: { id: orderId } });
  const currency = order?.currency?.trim().toUpperCase();
  return currency === "CNY" ? "CNY" : "USD";
}

@Injectable()
export class AiCreditPeriodicService implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly config: ConfigService,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  onModuleInit(): void {
    const intervalMs =
      this.config.getOrThrow<EntitlementConfig>("entitlement").aiCreditPeriodicIntervalMs;
    if (intervalMs <= 0) {
      logger.log("periodic AI credit grants disabled (ENTITLEMENT_AI_CREDIT_PERIODIC_MS=0)");
      return;
    }
    // Validate the env table at boot so a typo fails the process, not one pass.
    parseMonthlyPoints(process.env);
    this.timer = setInterval(() => {
      void this.runOnce();
    }, intervalMs);
    this.timer.unref?.();
    setTimeout(() => void this.runOnce(), 15_000).unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Also used by tests and admin force-run. */
  async runOnce(now = new Date()): Promise<PeriodicRunResult | null> {
    if (this.running) return null;
    this.running = true;
    try {
      const result = await runPeriodicAiCreditGrants(this.dataSource.manager, {
        now,
        monthly: parseMonthlyPoints(process.env),
      });
      if (result.enqueued > 0 || result.failed > 0) {
        logger.log(
          `periodic ai credit pass: considered=${result.considered} enqueued=${result.enqueued} skipped=${result.skipped} failed=${result.failed}`,
        );
      }
      return result;
    } catch (err) {
      logger.error(
        `periodic ai credit pass failed: ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    } finally {
      this.running = false;
    }
  }
}
