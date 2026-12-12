import {
  MICRO_PER_PRODUCT_POINT,
  walletOwner,
  type AiCreditCurrency,
  type AiCreditGrantPayload,
} from "./ai-credit-policy";
import { PLAN_CODES, type PlanCode, type SubjectKind } from "./constants";

/**
 * C6 — periodic (monthly) AI point grants for active subscriptions.
 *
 * Yearly plans are paid once but grant points month by month, so a refund
 * after one month never leaves twelve months of points spendable.
 * Periods are anniversary months counted from the subscription start, not
 * calendar months: a user who subscribes on the 28th still gets a full month.
 * Only the current period is granted; missed months are not backfilled.
 */

export type MonthlyPointsTable = Record<string, Partial<Record<PlanCode, number>>>;

/** Approved per-product monthly points (points, not micro). Env overrides per plan. */
export const DEFAULT_MONTHLY_POINTS: MonthlyPointsTable = {
  // SPEC-MEMB-001 D3.
  vistaremote: { trial: 500, pro: 2_000, ultra: 10_000 },
  // SPEC-MEMB-002 D3 (VistaCast: cloud verify is the only metered AI).
  vistacast: { trial: 500, pro: 2_500, ultra: 12_500 },
  // SPEC-MEMB-003 D3 (SyncroBrain: Copilot / Autopilot tokens are the metered AI).
  syncrobrain: { trial: 500, pro: 2_500, ultra: 12_500 },
};

const PLAN_RANK: Record<PlanCode, number> = { trial: 0, pro: 1, ultra: 2, enterprise: 3 };

export function planRank(plan: PlanCode): number {
  return PLAN_RANK[plan];
}

/**
 * AI_CREDIT_MONTHLY_POINTS_JSON = {"blockyedu":{"pro":5000,"ultra":20000},"vistaremote":{"trial":null}}
 * A positive integer sets the points, null disables a default.
 */
export function parseMonthlyPoints(
  env: Record<string, string | undefined> = process.env,
): MonthlyPointsTable {
  const table: MonthlyPointsTable = {};
  for (const [product, plans] of Object.entries(DEFAULT_MONTHLY_POINTS)) {
    table[product] = { ...plans };
  }
  const text = env.AI_CREDIT_MONTHLY_POINTS_JSON?.trim() ?? "";
  if (!text) return table;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("AI_CREDIT_MONTHLY_POINTS_JSON is not valid JSON");
  }
  if (!isRecord(parsed)) {
    throw new Error("AI_CREDIT_MONTHLY_POINTS_JSON must be a JSON object");
  }
  for (const [product, plans] of Object.entries(parsed)) {
    if (!product.trim()) throw new Error("AI_CREDIT_MONTHLY_POINTS_JSON contains an empty product");
    if (!isRecord(plans)) {
      throw new Error(`AI_CREDIT_MONTHLY_POINTS_JSON.${product} must be an object`);
    }
    const row: Partial<Record<PlanCode, number>> = table[product] ?? {};
    table[product] = row;
    for (const [plan, value] of Object.entries(plans)) {
      if (!isPlanCode(plan)) {
        throw new Error(`AI_CREDIT_MONTHLY_POINTS_JSON.${product}.${plan} is not a plan code`);
      }
      if (value === null) {
        delete row[plan];
        continue;
      }
      if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
        throw new Error(
          `AI_CREDIT_MONTHLY_POINTS_JSON.${product}.${plan} must be a positive integer or null`,
        );
      }
      row[plan] = value;
    }
  }
  return table;
}

export function monthlyProductCodes(table: MonthlyPointsTable): string[] {
  return Object.entries(table)
    .filter(([, plans]) => Object.keys(plans).length > 0)
    .map(([product]) => product);
}

/** Add whole UTC months, clamping to the last day (Jan 31 + 1 month = Feb 28/29). */
export function addUtcMonths(from: Date, months: number): Date {
  const y = from.getUTCFullYear();
  const m = from.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(
      y,
      m,
      Math.min(from.getUTCDate(), lastDay),
      from.getUTCHours(),
      from.getUTCMinutes(),
      from.getUTCSeconds(),
      from.getUTCMilliseconds(),
    ),
  );
}

export interface GrantPeriod {
  index: number;
  start: Date;
  end: Date;
}

/** The anniversary month that contains `now`, or null before the subscription starts. */
export function periodAt(startsAt: Date, now: Date): GrantPeriod | null {
  if (now.getTime() < startsAt.getTime()) return null;
  let index = Math.max(
    0,
    (now.getUTCFullYear() - startsAt.getUTCFullYear()) * 12 +
      (now.getUTCMonth() - startsAt.getUTCMonth()) -
      1,
  );
  // The estimate above is at most one month early; step forward to the exact period.
  while (addUtcMonths(startsAt, index + 1).getTime() <= now.getTime()) index += 1;
  return { index, start: addUtcMonths(startsAt, index), end: addUtcMonths(startsAt, index + 1) };
}

/** Idempotency key shared by the outbox row and the AI Platform grant source id (<= 128 chars). */
export function periodicGrantKey(subscriptionId: string, periodStart: Date): string {
  return `sub:${subscriptionId}:${periodStart.toISOString().slice(0, 7)}`;
}

export function periodicGrantDedupeKey(grantKey: string): string {
  return `ai.credit.grant:${grantKey}`;
}

export interface PeriodicSubscription {
  id: string;
  subjectKind: SubjectKind;
  subjectId: string;
  productCode: string;
  planCode: PlanCode;
  startsAt: Date;
  endsAt: Date | null;
}

export interface PeriodicGrantPayload extends AiCreditGrantPayload {
  periodic: {
    subscriptionId: string;
    subject: string;
    productCode: string;
    planCode: PlanCode;
    points: number;
    periodStart: string;
    periodEnd: string;
  };
}

export type PeriodicPlan =
  | { ok: true; dedupeKey: string; payload: PeriodicGrantPayload }
  | { ok: false; reason: string };

export function planPeriodicGrant(input: {
  subscription: PeriodicSubscription;
  now: Date;
  monthly: MonthlyPointsTable;
  currency: AiCreditCurrency;
  /** Points already granted this period by a lower paid tier (upgrade: grant the difference). */
  alreadyGrantedMicro?: number;
}): PeriodicPlan {
  const { subscription: sub, now } = input;
  const points = input.monthly[sub.productCode]?.[sub.planCode];
  if (!points) {
    return { ok: false, reason: `no monthly points for ${sub.productCode}/${sub.planCode}` };
  }
  const owner = walletOwner(sub.subjectKind, sub.subjectId);
  if (!owner) return { ok: false, reason: `subject kind ${sub.subjectKind} has no AI wallet` };
  if (sub.endsAt && sub.endsAt.getTime() <= now.getTime()) {
    return { ok: false, reason: "subscription already ended" };
  }
  const period = periodAt(sub.startsAt, now);
  if (!period) return { ok: false, reason: "subscription has not started" };

  const amountMicro =
    points * MICRO_PER_PRODUCT_POINT - Math.max(0, input.alreadyGrantedMicro ?? 0);
  if (amountMicro <= 0) return { ok: false, reason: "tier difference already granted this period" };

  const endsMs = sub.endsAt
    ? Math.min(period.end.getTime(), sub.endsAt.getTime())
    : period.end.getTime();
  const key = periodicGrantKey(sub.id, period.start);
  return {
    ok: true,
    dedupeKey: periodicGrantDedupeKey(key),
    payload: {
      orderId: key,
      walletOwner: owner,
      amountMicro,
      currency: input.currency,
      expiresAt: new Date(endsMs).toISOString(),
      restrictTo: { productCodes: [sub.productCode] },
      kind: sub.planCode === "trial" ? "trial" : "subscription",
      periodic: {
        subscriptionId: sub.id,
        subject: `${owner.kind}:${owner.id}`,
        productCode: sub.productCode,
        planCode: sub.planCode,
        points,
        periodStart: period.start.toISOString(),
        periodEnd: period.end.toISOString(),
      },
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isPlanCode(value: string): value is PlanCode {
  return (PLAN_CODES as readonly string[]).includes(value);
}
