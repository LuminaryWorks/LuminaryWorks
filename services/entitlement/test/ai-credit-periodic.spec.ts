import type { EntityManager } from "typeorm";
import {
  addUtcMonths,
  parseMonthlyPoints,
  periodAt,
  periodicGrantKey,
  planPeriodicGrant,
  type PeriodicSubscription,
} from "../src/common/ai-credit-periodic";
import { OrderEntity } from "../src/database/entities/order.entity";
import { OutboxEventEntity } from "../src/database/entities/outbox-event.entity";
import { SubscriptionEntity } from "../src/database/entities/subscription.entity";
import { runPeriodicAiCreditGrants } from "../src/modules/orders/ai-credit-periodic.service";

const D = (iso: string) => new Date(iso);
const monthly = parseMonthlyPoints({});

function sub(overrides: Partial<PeriodicSubscription> = {}): PeriodicSubscription {
  return {
    id: "sub-1",
    subjectKind: "USER",
    subjectId: "user-1",
    productCode: "vistaremote",
    planCode: "pro",
    startsAt: D("2026-01-15T08:00:00Z"),
    endsAt: D("2027-01-15T08:00:00Z"),
    ...overrides,
  };
}

describe("monthly points table", () => {
  it("ships VistaRemote defaults and merges env overrides", () => {
    expect(monthly.vistaremote).toEqual({ trial: 500, pro: 2000, ultra: 10000 });
    expect(monthly.vistacast).toEqual({ trial: 500, pro: 2500, ultra: 12500 });
    expect(monthly.syncrobrain).toEqual({ trial: 500, pro: 2500, ultra: 12500 });
    const t = parseMonthlyPoints({
      AI_CREDIT_MONTHLY_POINTS_JSON:
        '{"blockyedu":{"pro":5000},"vistaremote":{"trial":null,"pro":3000}}',
    });
    expect(t.blockyedu).toEqual({ pro: 5000 });
    expect(t.vistaremote).toEqual({ pro: 3000, ultra: 10000 });
  });

  it("rejects bad input", () => {
    expect(() => parseMonthlyPoints({ AI_CREDIT_MONTHLY_POINTS_JSON: "{" })).toThrow();
    expect(() => parseMonthlyPoints({ AI_CREDIT_MONTHLY_POINTS_JSON: '{"x":{"gold":1}}' })).toThrow(
      /plan code/,
    );
    expect(() => parseMonthlyPoints({ AI_CREDIT_MONTHLY_POINTS_JSON: '{"x":{"pro":-1}}' })).toThrow(
      /positive integer/,
    );
  });
});

describe("anniversary periods", () => {
  it("clamps month ends", () => {
    expect(addUtcMonths(D("2026-01-31T00:00:00Z"), 1).toISOString()).toBe(
      "2026-02-28T00:00:00.000Z",
    );
    expect(addUtcMonths(D("2028-01-31T00:00:00Z"), 1).toISOString()).toBe(
      "2028-02-29T00:00:00.000Z",
    );
  });

  it("finds the period containing now", () => {
    const start = D("2026-01-15T08:00:00Z");
    expect(periodAt(start, D("2026-01-15T08:00:00Z"))?.index).toBe(0);
    expect(periodAt(start, D("2026-02-15T07:59:59Z"))?.index).toBe(0);
    expect(periodAt(start, D("2026-02-15T08:00:00Z"))?.index).toBe(1);
    expect(periodAt(start, D("2026-12-20T00:00:00Z"))?.index).toBe(11);
    expect(periodAt(start, D("2026-01-14T00:00:00Z"))).toBeNull();
  });
});

describe("planPeriodicGrant", () => {
  it("grants the plan's monthly points as a subscription grant bound to the product", () => {
    const plan = planPeriodicGrant({
      subscription: sub(),
      now: D("2026-03-01T00:00:00Z"),
      monthly,
      currency: "USD",
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.payload.orderId).toBe("sub:sub-1:2026-02");
    expect(plan.dedupeKey).toBe("ai.credit.grant:sub:sub-1:2026-02");
    expect(plan.payload.amountMicro).toBe(2000 * 1_000_000);
    expect(plan.payload.kind).toBe("subscription");
    expect(plan.payload.currency).toBe("USD");
    expect(plan.payload.restrictTo).toEqual({ productCodes: ["vistaremote"] });
    expect(plan.payload.expiresAt).toBe("2026-03-15T08:00:00.000Z");
    expect(plan.payload.walletOwner).toEqual({ kind: "user", id: "user-1" });
  });

  it("clips expiry to the subscription end in the last period", () => {
    const plan = planPeriodicGrant({
      subscription: sub({ endsAt: D("2026-02-20T00:00:00Z") }),
      now: D("2026-02-16T00:00:00Z"),
      monthly,
      currency: "USD",
    });
    expect(plan.ok && plan.payload.expiresAt).toBe("2026-02-20T00:00:00.000Z");
  });

  it("subtracts a lower tier's grant and skips when nothing is left", () => {
    const upgrade = planPeriodicGrant({
      subscription: sub({ planCode: "ultra" }),
      now: D("2026-03-01T00:00:00Z"),
      monthly,
      currency: "USD",
      alreadyGrantedMicro: 2000 * 1_000_000,
    });
    expect(upgrade.ok && upgrade.payload.amountMicro).toBe(8000 * 1_000_000);
    const none = planPeriodicGrant({
      subscription: sub(),
      now: D("2026-03-01T00:00:00Z"),
      monthly,
      currency: "USD",
      alreadyGrantedMicro: 5000 * 1_000_000,
    });
    expect(none.ok).toBe(false);
  });

  it("marks trial points as trial and ignores unconfigured products", () => {
    const trial = planPeriodicGrant({
      subscription: sub({ planCode: "trial" }),
      now: D("2026-01-16T00:00:00Z"),
      monthly,
      currency: "USD",
    });
    expect(trial.ok && trial.payload.kind).toBe("trial");
    expect(
      planPeriodicGrant({
        subscription: sub({ productCode: "datatalk" }),
        now: D("2026-01-16T00:00:00Z"),
        monthly,
        currency: "USD",
      }).ok,
    ).toBe(false);
  });
});

interface Row {
  dedupeKey: string;
  payload: Record<string, unknown>;
}

function harness(subs: Partial<SubscriptionEntity>[], orders: Record<string, string> = {}) {
  const saved: Row[] = [];
  const manager = {
    async find(entity: unknown) {
      return entity === SubscriptionEntity ? subs : [];
    },
    async findOne(entity: unknown, opts?: { where?: { dedupeKey?: string; id?: string } }) {
      if (entity === OutboxEventEntity) {
        return saved.find((r) => r.dedupeKey === opts?.where?.dedupeKey) ?? null;
      }
      if (entity === OrderEntity) {
        const currency = orders[opts?.where?.id ?? ""];
        return currency ? { currency } : null;
      }
      return null;
    },
    create(_entity: unknown, data: Row) {
      return { ...data };
    },
    async save(row: Row) {
      saved.push(row);
      return row;
    },
  };
  return { saved, manager: manager as unknown as EntityManager };
}

function entity(overrides: Partial<SubscriptionEntity>): Partial<SubscriptionEntity> {
  return {
    id: "sub-1",
    subjectKind: "USER",
    subjectId: "user-1",
    productCode: "vistaremote",
    planCode: "pro",
    status: "active",
    startsAt: D("2026-01-15T08:00:00Z"),
    endsAt: D("2027-01-15T08:00:00Z"),
    sourceRef: "ord-1",
    ...overrides,
  };
}

describe("runPeriodicAiCreditGrants", () => {
  const now = D("2026-03-01T00:00:00Z");

  it("queues once per period and uses the paying currency", async () => {
    const h = harness([entity({})], { "ord-1": "CNY" });
    const first = await runPeriodicAiCreditGrants(h.manager, { now, monthly });
    expect(first).toMatchObject({ considered: 1, enqueued: 1, failed: 0 });
    expect(h.saved).toHaveLength(1);
    expect(h.saved[0]?.payload.currency).toBe("CNY");
    const again = await runPeriodicAiCreditGrants(h.manager, { now, monthly });
    expect(again.enqueued).toBe(0);
    expect(h.saved).toHaveLength(1);
    const nextMonth = await runPeriodicAiCreditGrants(h.manager, {
      now: D("2026-03-20T00:00:00Z"),
      monthly,
    });
    expect(nextMonth.enqueued).toBe(1);
    expect(h.saved.map((r) => r.payload.orderId)).toEqual([
      "sub:sub-1:2026-02",
      "sub:sub-1:2026-03",
    ]);
  });

  it("skips expired, not-started and unconfigured subscriptions", async () => {
    const h = harness([
      entity({ id: "a", endsAt: D("2026-02-01T00:00:00Z") }),
      entity({ id: "b", subjectId: "u2", startsAt: D("2026-04-01T00:00:00Z") }),
      entity({ id: "c", subjectId: "u3", planCode: "enterprise" }),
    ]);
    const res = await runPeriodicAiCreditGrants(h.manager, { now, monthly });
    expect(res.enqueued).toBe(0);
    expect(h.saved).toHaveLength(0);
  });

  it("grants only the highest tier and only the difference after an upgrade", async () => {
    const proKey = periodicGrantKey("sub-pro", D("2026-02-10T00:00:00Z"));
    const h = harness([
      entity({
        id: "sub-pro",
        planCode: "pro",
        startsAt: D("2026-01-10T00:00:00Z"),
        endsAt: D("2027-01-10T00:00:00Z"),
      }),
      entity({
        id: "sub-ultra",
        planCode: "ultra",
        startsAt: D("2026-02-20T00:00:00Z"),
        endsAt: D("2027-02-20T00:00:00Z"),
      }),
    ]);
    // Pro's current period (Feb 10 - Mar 10) already granted 2,000 points.
    h.saved.push({
      dedupeKey: `ai.credit.grant:${proKey}`,
      payload: { kind: "subscription", amountMicro: 2000 * 1_000_000 },
    });
    const res = await runPeriodicAiCreditGrants(h.manager, {
      now: D("2026-03-01T00:00:00Z"),
      monthly,
    });
    expect(res.enqueued).toBe(1);
    const row = h.saved.at(-1);
    expect(row?.payload.orderId).toBe("sub:sub-ultra:2026-02");
    expect(row?.payload.amountMicro).toBe(8000 * 1_000_000);
  });
});
