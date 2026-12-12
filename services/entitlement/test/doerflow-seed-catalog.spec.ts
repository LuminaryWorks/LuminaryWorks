import { randomUUID } from "node:crypto";
import { PRODUCT_CODES } from "../src/common/constants";
import {
  CATALOG,
  DOERFLOW_INTEGRATION_FEATURE_CODES,
  DOERFLOW_INTEGRATION_QUOTAS,
  DOERFLOW_INTEGRATION_WRITE_CODES,
  DOERFLOW_PLAN_LIMITS,
  DOERFLOW_TOC_UNSOLD_FEATURE_CODES,
  SAMPLE_BUNDLE,
  SEED_OFFERINGS,
  VISTAREMOTE_PLAN_LIMITS,
  VISTAREMOTE_SESSION_FEATURE_CODE,
  doerflowIntegrationPlanFeatures,
} from "../src/database/seed-catalog";
import { applyCatalog } from "../src/database/seed-apply";
import { BundleEntity } from "../src/database/entities/bundle.entity";
import { BundleItemEntity } from "../src/database/entities/bundle-item.entity";
import { CatalogRevisionEntity } from "../src/database/entities/catalog-revision.entity";
import { FeatureEntity } from "../src/database/entities/feature.entity";
import { OfferingEntity } from "../src/database/entities/offering.entity";
import { PlanEntity } from "../src/database/entities/plan.entity";
import { PlanFeatureEntity } from "../src/database/entities/plan-feature.entity";
import { ProductEntity } from "../src/database/entities/product.entity";

const PROTOCOL_ECONOMICS_CODES = [
  "protocol.fee",
  "job.unit_price",
  "escrow",
  "escrow.lock",
  "gas",
  "gas.sponsor",
];

type Row = Record<string, unknown> & { id: string };

class MemoryRepository {
  readonly items: Row[] = [];

  create(value: Record<string, unknown>): Row {
    return { id: randomUUID(), ...value };
  }

  async find({ where }: { where?: Record<string, unknown> } = {}): Promise<Row[]> {
    if (!where) return [...this.items];
    return this.items.filter((row) =>
      Object.entries(where).every(([key, expected]) => row[key] === expected),
    );
  }

  async findOne({ where }: { where: Record<string, unknown> }): Promise<Row | null> {
    return (await this.find({ where }))[0] ?? null;
  }

  async save(row: Row): Promise<Row> {
    const index = this.items.findIndex((item) => item.id === row.id);
    if (index >= 0) this.items[index] = row;
    else this.items.push(row);
    return row;
  }

  async remove(row: Row): Promise<Row> {
    const index = this.items.findIndex((item) => item.id === row.id);
    if (index >= 0) this.items.splice(index, 1);
    return row;
  }
}

function memoryDataSource() {
  const repos = new Map<unknown, MemoryRepository>([
    [ProductEntity, new MemoryRepository()],
    [FeatureEntity, new MemoryRepository()],
    [PlanEntity, new MemoryRepository()],
    [PlanFeatureEntity, new MemoryRepository()],
    [BundleEntity, new MemoryRepository()],
    [BundleItemEntity, new MemoryRepository()],
    [CatalogRevisionEntity, new MemoryRepository()],
    [OfferingEntity, new MemoryRepository()],
  ]);
  return {
    repos,
    getRepository: (entity: unknown) => {
      const repo = repos.get(entity);
      if (!repo) throw new Error(`unknown repository ${String(entity)}`);
      return repo;
    },
  };
}

describe("DoerFlow integration entitlement catalog", () => {
  const doerflow = CATALOG.find((product) => product.code === "doerflow");

  it("ships sellable DoerFlow without a trial plan", () => {
    expect(doerflow).toBeDefined();
    expect(doerflow?.trialPolicy).toBe("disabled");
    expect(doerflow?.sellable).toBe(true);
    expect(doerflow?.plans.map((plan) => plan.code)).toEqual(["pro", "ultra", "enterprise"]);
    expect(doerflow?.features.some((row) => row.code === "task.publish.trial")).toBe(false);
    expect(doerflow?.features.some((row) => row.code === "api.request.trial")).toBe(false);
    const pro = doerflow?.plans.find((plan) => plan.code === "pro");
    expect(pro?.features.find((row) => row.code === "task.publish.monthly")?.limitValue).toBe(
      DOERFLOW_PLAN_LIMITS.pro.taskPublishMonthly,
    );
    expect(pro?.features.find((row) => row.code === "api.request.monthly")?.limitValue).toBe(
      DOERFLOW_PLAN_LIMITS.pro.apiRequestMonthly,
    );
  });

  it("adds provider register, event submit, and monthly event/API quotas", () => {
    const codes = new Set(doerflow?.features.map((feature) => feature.code));
    expect(codes.has(DOERFLOW_INTEGRATION_FEATURE_CODES.providerRegister)).toBe(true);
    expect(codes.has(DOERFLOW_INTEGRATION_FEATURE_CODES.eventSubmit)).toBe(true);
    expect(codes.has(DOERFLOW_INTEGRATION_FEATURE_CODES.eventMonthly)).toBe(true);
    expect(codes.has(DOERFLOW_INTEGRATION_FEATURE_CODES.apiMonthly)).toBe(true);

    const eventMonthly = doerflow?.features.find(
      (feature) => feature.code === DOERFLOW_INTEGRATION_FEATURE_CODES.eventMonthly,
    );
    const apiMonthly = doerflow?.features.find(
      (feature) => feature.code === DOERFLOW_INTEGRATION_FEATURE_CODES.apiMonthly,
    );
    expect(eventMonthly).toMatchObject({ kind: "quota", quotaPeriod: "calendar_month" });
    expect(apiMonthly).toMatchObject({ kind: "quota", quotaPeriod: "calendar_month" });
  });

  it("keeps Pro closed for provider/event writes and omits integration quotas", () => {
    const pro = doerflow?.plans.find((plan) => plan.code === "pro");
    const codes = new Set(pro?.features.map((feature) => feature.code));
    for (const write of DOERFLOW_INTEGRATION_WRITE_CODES) {
      expect(codes.has(write)).toBe(false);
    }
    expect(codes.has(DOERFLOW_INTEGRATION_FEATURE_CODES.eventMonthly)).toBe(false);
    expect(codes.has(DOERFLOW_INTEGRATION_FEATURE_CODES.apiMonthly)).toBe(false);
    expect(doerflowIntegrationPlanFeatures("pro")).toEqual([]);
    expect(doerflowIntegrationPlanFeatures("ultra")).toEqual([]);
  });

  it("keeps ToC unsold features off Pro/Ultra and on Enterprise only", () => {
    const pro = doerflow?.plans.find((plan) => plan.code === "pro");
    const ultra = doerflow?.plans.find((plan) => plan.code === "ultra");
    const enterprise = doerflow?.plans.find((plan) => plan.code === "enterprise");
    const proCodes = new Set(pro?.features.map((feature) => feature.code));
    const ultraCodes = new Set(ultra?.features.map((feature) => feature.code));
    const enterpriseCodes = new Set(enterprise?.features.map((feature) => feature.code));
    for (const code of DOERFLOW_TOC_UNSOLD_FEATURE_CODES) {
      expect(proCodes.has(code)).toBe(false);
      expect(ultraCodes.has(code)).toBe(false);
    }
    expect(enterpriseCodes.has("ai.strategy.run")).toBe(true);
    expect(enterpriseCodes.has("settlement.merkle_batch")).toBe(true);
    expect(enterpriseCodes.has("admin.ops.read")).toBe(true);
    expect(enterpriseCodes.has(DOERFLOW_INTEGRATION_FEATURE_CODES.providerRegister)).toBe(true);

    expect(pro?.features.find((row) => row.code === "agent.limit")?.limitValue).toBe(
      DOERFLOW_PLAN_LIMITS.pro.agents,
    );
    expect(pro?.features.find((row) => row.code === "task.publish.monthly")?.limitValue).toBe(
      DOERFLOW_PLAN_LIMITS.pro.taskPublishMonthly,
    );
    expect(pro?.features.find((row) => row.code === "api.request.monthly")?.limitValue).toBe(
      DOERFLOW_PLAN_LIMITS.pro.apiRequestMonthly,
    );
    expect(ultra?.features.find((row) => row.code === "agent.limit")?.limitValue).toBe(
      DOERFLOW_PLAN_LIMITS.ultra.agents,
    );
    expect(ultra?.features.find((row) => row.code === "task.publish.monthly")?.limitValue).toBe(
      DOERFLOW_PLAN_LIMITS.ultra.taskPublishMonthly,
    );
    expect(ultra?.features.find((row) => row.code === "api.request.monthly")?.limitValue).toBe(
      DOERFLOW_PLAN_LIMITS.ultra.apiRequestMonthly,
    );
    expect(DOERFLOW_PLAN_LIMITS.ultra.agents).toBeGreaterThan(DOERFLOW_PLAN_LIMITS.pro.agents);
    expect(DOERFLOW_PLAN_LIMITS.ultra.taskPublishMonthly).toBeGreaterThan(
      DOERFLOW_PLAN_LIMITS.pro.taskPublishMonthly,
    );
    expect(DOERFLOW_PLAN_LIMITS.ultra.apiRequestMonthly).toBeGreaterThan(
      DOERFLOW_PLAN_LIMITS.pro.apiRequestMonthly,
    );
  });

  it("maps Enterprise-only integration writes and high monthly quotas", () => {
    const plan = doerflow?.plans.find((item) => item.code === "enterprise");
    const byCode = new Map(plan?.features.map((feature) => [feature.code, feature]));
    expect(byCode.get(DOERFLOW_INTEGRATION_FEATURE_CODES.providerRegister)).toBeDefined();
    expect(byCode.get(DOERFLOW_INTEGRATION_FEATURE_CODES.eventSubmit)).toBeDefined();
    expect(byCode.get(DOERFLOW_INTEGRATION_FEATURE_CODES.eventMonthly)?.limitValue).toBe(
      DOERFLOW_INTEGRATION_QUOTAS.enterprise.eventMonthly,
    );
    expect(byCode.get(DOERFLOW_INTEGRATION_FEATURE_CODES.apiMonthly)?.limitValue).toBe(
      DOERFLOW_INTEGRATION_QUOTAS.enterprise.apiMonthly,
    );
  });

  it("does not sell protocol fees, job unit prices, escrow, or gas as plan features", () => {
    const codes = CATALOG.flatMap((product) => product.features.map((feature) => feature.code));
    for (const forbidden of PROTOCOL_ECONOMICS_CODES) {
      expect(codes).not.toContain(forbidden);
    }
  });

  it("sells VistaCast and SyncroBrain with a 7-day Trial", () => {
    expect(CATALOG.map((product) => product.code)).toEqual([
      "vistaremote",
      "blockyedu",
      "dataluminary",
      "doerflow",
      "vistacast",
      "syncrobrain",
    ]);
    expect([...PRODUCT_CODES]).toEqual([
      "dataluminary",
      "blockyedu",
      "vistaremote",
      "doerflow",
      "vistacast",
      "syncrobrain",
    ]);
    const vistacast = CATALOG.find((row) => row.code === "vistacast");
    expect(vistacast?.trialPolicy).toBe("standard_7d");
    expect(vistacast?.sellable).toBe(true);
    expect(vistacast?.plans.map((plan) => plan.code)).toEqual([
      "trial",
      "pro",
      "ultra",
      "enterprise",
    ]);
    const syncrobrain = CATALOG.find((row) => row.code === "syncrobrain");
    expect(syncrobrain?.trialPolicy).toBe("standard_7d");
    expect(syncrobrain?.sellable).toBe(true);
    expect(syncrobrain?.plans.map((plan) => plan.code)).toEqual([
      "trial",
      "pro",
      "ultra",
      "enterprise",
    ]);
    expect(SAMPLE_BUNDLE.productCodes).toEqual(["dataluminary", "blockyedu", "vistaremote"]);
    expect(SAMPLE_BUNDLE.productCodes).not.toContain("vistacast");
    expect(SAMPLE_BUNDLE.productCodes).not.toContain("syncrobrain");
    expect(SEED_OFFERINGS.some((row) => row.sku === "vistacast.pro.month.CNY")).toBe(true);
    expect(SEED_OFFERINGS.some((row) => row.sku === "syncrobrain.credits.5200")).toBe(true);
    expect(
      SEED_OFFERINGS.filter((row) => (row.kind ?? "subscription") === "subscription").every(
        (row) => row.planCode === "pro" || row.planCode === "ultra",
      ),
    ).toBe(true);
    expect(vistacast?.features.some((row) => row.code === "broadcast.publish")).toBe(false);
    expect(vistacast?.features.some((row) => row.code === "camera.limit")).toBe(true);
    expect(syncrobrain?.features.some((row) => row.code === "session.host")).toBe(false);
    expect(syncrobrain?.features.some((row) => row.code === "device.limit")).toBe(true);
  });

  it("keeps feature and plan codes unique per product", () => {
    for (const product of CATALOG) {
      const featureCodes = product.features.map((feature) => feature.code);
      expect(new Set(featureCodes).size).toBe(featureCodes.length);
      const planCodes = product.plans.map((plan) => plan.code);
      expect(new Set(planCodes).size).toBe(planCodes.length);
      const knownFeatures = new Set(featureCodes);
      for (const plan of product.plans) {
        for (const feature of plan.features) {
          expect(knownFeatures.has(feature.code)).toBe(true);
        }
      }
    }
  });
});

describe("applyCatalog idempotency", () => {
  it("re-running seed does not duplicate products, features, plans, or plan features", async () => {
    const ds = memoryDataSource();
    await applyCatalog(ds as never);
    const snapshot = () => ({
      products: ds.repos.get(ProductEntity)?.items.length,
      features: ds.repos.get(FeatureEntity)?.items.length,
      plans: ds.repos.get(PlanEntity)?.items.length,
      planFeatures: ds.repos.get(PlanFeatureEntity)?.items.length,
      bundles: ds.repos.get(BundleEntity)?.items.length,
      bundleItems: ds.repos.get(BundleItemEntity)?.items.length,
      revisions: ds.repos.get(CatalogRevisionEntity)?.items.length,
      offerings: ds.repos.get(OfferingEntity)?.items.length,
    });
    const first = snapshot();
    await applyCatalog(ds as never);
    expect(snapshot()).toEqual(first);

    const products = ds.repos.get(ProductEntity)?.items ?? [];
    const doerflow = products.find((product) => product.code === "doerflow");
    expect(doerflow?.trialPolicy).toBe("disabled");
    expect(doerflow?.sellable).toBe(true);
    expect(products.find((product) => product.code === "vistacast")?.sellable).toBe(true);
    expect(products.find((product) => product.code === "syncrobrain")?.sellable).toBe(true);

    const offerings = ds.repos.get(OfferingEntity)?.items ?? [];
    expect(offerings).toHaveLength(SEED_OFFERINGS.length);
    expect(offerings.every((row) => row.active)).toBe(true);
    expect(offerings.some((row) => row.productCode === "vistacast")).toBe(true);
    expect(offerings.some((row) => row.productCode === "syncrobrain")).toBe(true);
    expect(
      offerings
        .filter((row) => row.kind === "subscription" || row.kind == null)
        .every((row) => row.planCode === "pro" || row.planCode === "ultra"),
    ).toBe(true);
    const creditPacks = offerings.filter((row) => row.kind === "ai_credit_pack");
    // 5 products × 6 CNY + 6 USD = 60 (exact 6/currency for a clean 2×3 UI grid).
    expect(creditPacks).toHaveLength(60);
    expect(creditPacks.filter((row) => row.productCode === "vistacast")).toHaveLength(12);
    expect(creditPacks.filter((row) => row.productCode === "syncrobrain")).toHaveLength(12);
    expect(creditPacks.filter((row) => row.productCode === "dataluminary")).toHaveLength(12);
    expect(creditPacks.filter((row) => row.productCode === "vistaremote")).toHaveLength(12);
    expect(
      creditPacks.every((row) => row.planCode == null && row.interval === "once" && row.active),
    ).toBe(true);
    expect(ds.repos.get(CatalogRevisionEntity)?.items).toHaveLength(1);

    const features = ds.repos.get(FeatureEntity)?.items ?? [];
    const plans = ds.repos.get(PlanEntity)?.items ?? [];
    const planFeatures = ds.repos.get(PlanFeatureEntity)?.items ?? [];
    const doerflowFeatures = features.filter((feature) => feature.productId === doerflow?.id);
    expect(
      doerflowFeatures.some(
        (feature) => feature.code === DOERFLOW_INTEGRATION_FEATURE_CODES.providerRegister,
      ),
    ).toBe(true);

    const pro = plans.find((plan) => plan.productId === doerflow?.id && plan.code === "pro");
    const ultra = plans.find((plan) => plan.productId === doerflow?.id && plan.code === "ultra");
    const enterprise = plans.find(
      (plan) => plan.productId === doerflow?.id && plan.code === "enterprise",
    );
    const eventFeature = doerflowFeatures.find(
      (feature) => feature.code === DOERFLOW_INTEGRATION_FEATURE_CODES.eventMonthly,
    );
    const registerFeature = doerflowFeatures.find(
      (feature) => feature.code === DOERFLOW_INTEGRATION_FEATURE_CODES.providerRegister,
    );
    expect(
      planFeatures.find((row) => row.planId === pro?.id && row.featureId === eventFeature?.id),
    ).toBeUndefined();
    expect(
      planFeatures.find((row) => row.planId === pro?.id && row.featureId === registerFeature?.id),
    ).toBeUndefined();
    expect(
      planFeatures.find((row) => row.planId === ultra?.id && row.featureId === eventFeature?.id),
    ).toBeUndefined();
    expect(
      planFeatures.find((row) => row.planId === ultra?.id && row.featureId === registerFeature?.id),
    ).toBeUndefined();
    const enterpriseMapping = planFeatures.find(
      (row) => row.planId === enterprise?.id && row.featureId === eventFeature?.id,
    );
    expect(enterpriseMapping?.limitValue).toBe(
      String(DOERFLOW_INTEGRATION_QUOTAS.enterprise.eventMonthly),
    );

    const vistaremote = products.find((product) => product.code === "vistaremote");
    const sessionFeature = features.find(
      (feature) =>
        feature.productId === vistaremote?.id && feature.code === VISTAREMOTE_SESSION_FEATURE_CODE,
    );
    expect(sessionFeature?.quotaPeriod).toBe("concurrent");
    expect(sessionFeature?.meteringMode).toBe("gauge");
    const vrPro = plans.find((plan) => plan.productId === vistaremote?.id && plan.code === "pro");
    expect(
      planFeatures.find((row) => row.planId === vrPro?.id && row.featureId === sessionFeature?.id)
        ?.limitValue,
    ).toBe(String(VISTAREMOTE_PLAN_LIMITS.pro.concurrentSessions));
  });

  it("re-seed prunes stale Pro provider/event write mappings", async () => {
    const ds = memoryDataSource();
    await applyCatalog(ds as never);
    const products = ds.repos.get(ProductEntity)?.items ?? [];
    const doerflow = products.find((product) => product.code === "doerflow");
    const plans = ds.repos.get(PlanEntity)?.items ?? [];
    const features = ds.repos.get(FeatureEntity)?.items ?? [];
    const planFeatures = ds.repos.get(PlanFeatureEntity);
    const pro = plans.find((plan) => plan.productId === doerflow?.id && plan.code === "pro");
    const registerFeature = features.find(
      (feature) =>
        feature.productId === doerflow?.id &&
        feature.code === DOERFLOW_INTEGRATION_FEATURE_CODES.providerRegister,
    );
    await planFeatures?.save({
      id: randomUUID(),
      planId: pro?.id,
      featureId: registerFeature?.id,
      effect: "allow",
      limitValue: null,
    });
    await applyCatalog(ds as never);
    expect(
      planFeatures?.items.find(
        (row) => row.planId === pro?.id && row.featureId === registerFeature?.id,
      ),
    ).toBeUndefined();
  });
});
