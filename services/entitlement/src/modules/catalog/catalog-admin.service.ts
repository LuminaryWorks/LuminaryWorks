import { Injectable } from "@nestjs/common";
import { InjectDataSource, InjectRepository } from "@nestjs/typeorm";
import { DataSource, In, type Repository } from "typeorm";
import {
  assertSellableOfferingPlan,
  assertUltraSupersetOfPro,
  isBillingInterval,
  isBillingMarket,
  isOfferingKind,
  isOfferingPlanCode,
  isSubscriptionInterval,
  type PlanFeatureSnapshot,
} from "../../common/catalog-pricing";
import { EntitlementException } from "../../common/errors";
import { CatalogRevisionEntity } from "../../database/entities/catalog-revision.entity";
import { OfferingEntity } from "../../database/entities/offering.entity";
import { PlanEntity } from "../../database/entities/plan.entity";
import { PlanFeatureEntity } from "../../database/entities/plan-feature.entity";
import { ProductEntity } from "../../database/entities/product.entity";
import {
  type CatalogOfferingSnapshot,
  type CatalogScope,
  offeringVisible,
  publishScopeViolation,
} from "../../common/catalog-scope";
import { AuditService } from "../audit/audit.service";
import { toPublicOffering } from "./catalog.service";

export type OfferingDraftInput = {
  sku: string;
  productCode: string;
  planCode?: string | null;
  interval: string;
  currency: string;
  amountMinor: number;
  market: string;
  active?: boolean;
  kind?: string;
  resourceRef?: string | null;
};

export type ProductOfferingUpsertInput = {
  kind: "course";
  resourceRef: string;
  amountMinor: number;
  currency: string;
  market: string;
  interval?: "once";
  active?: boolean;
  title?: string;
};

@Injectable()
export class CatalogAdminService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @InjectRepository(CatalogRevisionEntity)
    private readonly revisions: Repository<CatalogRevisionEntity>,
    @InjectRepository(OfferingEntity)
    private readonly offerings: Repository<OfferingEntity>,
    @InjectRepository(ProductEntity)
    private readonly products: Repository<ProductEntity>,
    @InjectRepository(PlanEntity)
    private readonly plans: Repository<PlanEntity>,
    @InjectRepository(PlanFeatureEntity)
    private readonly planFeatures: Repository<PlanFeatureEntity>,
    private readonly audit: AuditService,
  ) {}

  async listRevisions() {
    const rows = await this.revisions.find({ order: { version: "DESC" } });
    return {
      items: rows.map((row) => ({
        id: row.id,
        version: row.version,
        status: row.status,
        notes: row.notes,
        publishedAt: row.publishedAt,
        supersededAt: row.supersededAt,
        createdAt: row.createdAt,
      })),
    };
  }

  async getRevision(id: string, scope: CatalogScope = { kind: "all" }) {
    const revision = await this.revisions.findOne({ where: { id } });
    if (!revision) {
      throw new EntitlementException("NOT_FOUND", `Unknown catalog revision ${id}`);
    }
    const offerings = await this.offerings.find({
      where: { revisionId: revision.id },
      order: { sku: "ASC" },
    });
    return {
      id: revision.id,
      version: revision.version,
      status: revision.status,
      notes: revision.notes,
      publishedAt: revision.publishedAt,
      supersededAt: revision.supersededAt,
      createdAt: revision.createdAt,
      offerings: offerings
        .filter((row) => offeringVisible(scope, row.productCode))
        .map(toPublicOffering),
    };
  }

  async createDraft(input: {
    notes?: string;
    copyFromPublished?: boolean;
    offerings?: OfferingDraftInput[];
    actor: string;
    requestId?: string;
    scope?: CatalogScope;
  }) {
    const existing = await this.revisions.find();
    const nextVersion =
      existing.reduce((max, row) => (row.version > max ? row.version : max), 0) + 1;
    const copyFromPublished = input.copyFromPublished !== false;
    const published = copyFromPublished
      ? await this.revisions.findOne({ where: { status: "published" } })
      : null;
        const source: OfferingDraftInput[] =
      input.offerings ??
      (published
        ? (await this.offerings.find({ where: { revisionId: published.id } })).map((row) =>
            this.toDraftInput(row),
          )
        : []);

    const revision = await this.revisions.save(
      this.revisions.create({
        version: nextVersion,
        status: "draft",
        notes: input.notes ?? null,
        publishedAt: null,
        supersededAt: null,
      }),
    );
    const drafts = await this.validatedOfferingRows(source);
    for (const draft of drafts) {
      await this.offerings.save(
        this.offerings.create({
          ...draft,
          revisionId: revision.id,
        }),
      );
    }
    await this.audit.record({
      actor: input.actor,
      action: "catalog.revision.create",
      resourceType: "catalog_revision",
      resourceId: revision.id,
      requestId: input.requestId,
      payload: { version: revision.version, copyFromPublished },
    });
    return this.getRevision(revision.id, input.scope ?? { kind: "all" });
  }

  async replaceDraftOfferings(
    revisionId: string,
    offerings: OfferingDraftInput[],
    opts: { actor: string; requestId?: string; scope?: CatalogScope },
  ) {
    const scope = opts.scope ?? { kind: "all" };
    const revision = await this.requireDraft(revisionId);
    const existing = await this.offerings.find({ where: { revisionId: revision.id } });
    if (scope.kind === "products") {
      const outside = offerings.filter((row) => !scope.productCodes.includes(row.productCode));
      if (outside.length > 0) {
        throw new EntitlementException(
          "FORBIDDEN",
          "Catalog changes are limited to your products",
          {
            details: { productCodes: outside.map((row) => row.productCode) },
          },
        );
      }
    }
    const kept =
      scope.kind === "all"
        ? []
        : existing
            .filter((row) => !scope.productCodes.includes(row.productCode))
            .map((row) => this.snapshotOf(row));
    const rows = await this.validatedOfferingRows([...kept, ...offerings]);
    if (existing.length > 0) await this.offerings.remove(existing);
    for (const row of rows) {
      await this.offerings.save(this.offerings.create({ ...row, revisionId: revision.id }));
    }
    await this.audit.record({
      actor: opts.actor,
      action: "catalog.revision.offerings.replace",
      resourceType: "catalog_revision",
      resourceId: revision.id,
      requestId: opts.requestId,
      payload: { count: rows.length },
    });
    return this.getRevision(revision.id, scope);
  }

  async publish(
    revisionId: string,
    opts: { actor: string; requestId?: string; scope?: CatalogScope },
  ) {
    const revision = await this.requireDraft(revisionId);
    const offerings = await this.offerings.find({ where: { revisionId: revision.id } });
    await this.validatedOfferingRows(offerings.map((row) => this.toDraftInput(row)));
    await this.assertPublishAllowed(
      offerings.map((row) => this.snapshotOf(row)),
      opts.scope,
    );
    await this.assertCurrentUltraSuperset();

    await this.dataSource.transaction(async (manager) => {
      const current = await manager.findOne(CatalogRevisionEntity, {
        where: { status: "published" },
      });
      if (current && current.id !== revision.id) {
        current.status = "superseded";
        current.supersededAt = new Date();
        await manager.save(current);
      }
      revision.status = "published";
      revision.publishedAt = new Date();
      revision.supersededAt = null;
      await manager.save(revision);
    });

    await this.audit.record({
      actor: opts.actor,
      action: "catalog.revision.publish",
      resourceType: "catalog_revision",
      resourceId: revision.id,
      requestId: opts.requestId,
      payload: { version: revision.version },
    });
    return this.getRevision(revision.id, opts.scope ?? { kind: "all" });
  }

  async rollback(
    revisionId: string,
    opts: { actor: string; requestId?: string; scope?: CatalogScope },
  ) {
    const revision = await this.revisions.findOne({ where: { id: revisionId } });
    if (!revision) {
      throw new EntitlementException("NOT_FOUND", `Unknown catalog revision ${revisionId}`);
    }
    if (revision.status === "draft") {
      throw new EntitlementException("VALIDATION_ERROR", "Cannot rollback to a draft revision");
    }
    if (revision.status === "published") {
      return this.getRevision(revision.id, opts.scope ?? { kind: "all" });
    }
    const targetOfferings = await this.offerings.find({ where: { revisionId: revision.id } });
    await this.assertPublishAllowed(
      targetOfferings.map((row) => this.snapshotOf(row)),
      opts.scope,
    );

    await this.dataSource.transaction(async (manager) => {
      const current = await manager.findOne(CatalogRevisionEntity, {
        where: { status: "published" },
      });
      if (current && current.id !== revision.id) {
        current.status = "superseded";
        current.supersededAt = new Date();
        await manager.save(current);
      }
      revision.status = "published";
      revision.publishedAt = revision.publishedAt ?? new Date();
      revision.supersededAt = null;
      await manager.save(revision);
    });

    await this.audit.record({
      actor: opts.actor,
      action: "catalog.revision.rollback",
      resourceType: "catalog_revision",
      resourceId: revision.id,
      requestId: opts.requestId,
      payload: { version: revision.version },
    });
    return this.getRevision(revision.id, opts.scope ?? { kind: "all" });
  }

  private toDraftInput(row: OfferingEntity): OfferingDraftInput {
    return {
      sku: row.sku,
      productCode: row.productCode,
      planCode: row.planCode,
      interval: row.interval,
      currency: row.currency,
      amountMinor: row.amountMinor,
      market: row.market,
      active: row.active,
      kind: row.kind,
      resourceRef: row.resourceRef,
    };
  }

  private snapshotOf(row: {
    sku: string;
    productCode: string;
    planCode: string | null;
    interval: string;
    currency: string;
    amountMinor: number;
    market: string;
    active: boolean;
  }): CatalogOfferingSnapshot {
    return {
      sku: row.sku,
      productCode: row.productCode,
      planCode: row.planCode ?? "",
      interval: row.interval,
      currency: row.currency,
      amountMinor: row.amountMinor,
      market: row.market,
      active: row.active,
    };
  }

  async upsertProductOffering(
    productCode: string,
    sku: string,
    input: ProductOfferingUpsertInput,
    opts: { actor: string; requestId?: string; scope?: CatalogScope },
  ) {
    const scope = opts.scope ?? { kind: "all" };
    if (!offeringVisible(scope, productCode)) {
      throw new EntitlementException("FORBIDDEN", `No catalog scope for ${productCode}`);
    }
    if (input.kind !== "course") {
      throw new EntitlementException(
        "PAYMENT_OFFERING_INVALID",
        "Only kind=course is supported on product offering upsert",
      );
    }
    const expectedSku = `${productCode}.course.${input.resourceRef}`;
    if (sku !== expectedSku) {
      throw new EntitlementException("PAYMENT_OFFERING_INVALID", `Course SKU must be ${expectedSku}`, {
        details: { sku, expectedSku },
      });
    }
    const product = await this.products.findOne({ where: { code: productCode, active: true } });
    if (!product) {
      throw new EntitlementException("NOT_FOUND", `Unknown product ${productCode}`, {
        productCode,
      });
    }
    if (!product.sellable) {
      throw new EntitlementException(
        "PRODUCT_NOT_SELLABLE",
        `Product ${productCode} is not sellable`,
        { productCode },
      );
    }
    if (
      typeof input.amountMinor !== "number" ||
      !Number.isInteger(input.amountMinor) ||
      input.amountMinor <= 0
    ) {
      throw new EntitlementException(
        "PAYMENT_OFFERING_INVALID",
        "Offering amountMinor must be a positive integer",
      );
    }
    if (!input.currency?.trim()) {
      throw new EntitlementException("PAYMENT_OFFERING_INVALID", "Offering currency is required");
    }
    if (!isBillingMarket(input.market)) {
      throw new EntitlementException("PAYMENT_OFFERING_INVALID", "Offering market must be CN or GLOBAL");
    }
    if (!input.resourceRef?.trim()) {
      throw new EntitlementException("PAYMENT_OFFERING_INVALID", "Course offerings require resourceRef");
    }
    let published = await this.revisions.findOne({ where: { status: "published" } });
    if (!published) {
      published = await this.revisions.save(
        this.revisions.create({
          version: 1,
          status: "published",
          notes: "auto-created for course offering upsert",
          publishedAt: new Date(),
          supersededAt: null,
        }),
      );
    }
    let row = await this.offerings.findOne({
      where: { revisionId: published.id, sku },
    });
    if (!row) {
      row = this.offerings.create({
        sku,
        productCode,
        revisionId: published.id,
      });
    }
    row.planCode = null;
    row.interval = "once";
    row.currency = input.currency.trim().toUpperCase();
    row.amountMinor = input.amountMinor;
    row.market = input.market;
    row.kind = "course";
    row.resourceRef = input.resourceRef.trim();
    row.active = input.active !== false;
    const saved = await this.offerings.save(row);
    await this.audit.record({
      actor: opts.actor,
      action: "catalog.product.offering.upsert",
      resourceType: "offering",
      resourceId: saved.id,
      requestId: opts.requestId,
      payload: {
        productCode,
        sku,
        kind: saved.kind,
        resourceRef: saved.resourceRef,
        amountMinor: saved.amountMinor,
        currency: saved.currency,
        title: input.title ?? null,
      },
    });
    return toPublicOffering(saved);
  }

  private async assertPublishAllowed(
    draft: CatalogOfferingSnapshot[],
    scope: CatalogScope | undefined,
  ) {
    const activeScope = scope ?? { kind: "all" };
    if (activeScope.kind === "all") return;
    const published = await this.revisions.findOne({ where: { status: "published" } });
    const publishedRows = published
      ? await this.offerings.find({ where: { revisionId: published.id } })
      : [];
    const violation = publishScopeViolation(
      draft,
      publishedRows.map((row) => this.snapshotOf(row)),
      activeScope,
    );
    if (violation === "outside_product") {
      throw new EntitlementException("FORBIDDEN", "Catalog publish includes another product");
    }
    if (violation === "cross_product_bundle") {
      throw new EntitlementException(
        "FORBIDDEN",
        "Cross-product catalog bundles can only be published by a platform admin",
      );
    }
  }

  private async requireDraft(revisionId: string): Promise<CatalogRevisionEntity> {
    const revision = await this.revisions.findOne({ where: { id: revisionId } });
    if (!revision) {
      throw new EntitlementException("NOT_FOUND", `Unknown catalog revision ${revisionId}`);
    }
    if (revision.status !== "draft") {
      throw new EntitlementException("VALIDATION_ERROR", "Only draft revisions can be edited");
    }
    return revision;
  }

  async validatedOfferingRows(offerings: OfferingDraftInput[]): Promise<
    Array<{
      sku: string;
      productCode: string;
      planCode: OfferingEntity["planCode"];
      interval: OfferingEntity["interval"];
      currency: string;
      amountMinor: number;
      market: OfferingEntity["market"];
      kind: OfferingEntity["kind"];
      resourceRef: string | null;
      active: boolean;
    }>
  > {
    const seen = new Set<string>();
    const productCodes = [...new Set(offerings.map((row) => row.productCode))];
    const products =
      productCodes.length === 0
        ? []
        : await this.products.find({ where: { code: In(productCodes), active: true } });
    const byCode = new Map(products.map((p) => [p.code, p]));
    const rows = [];
    for (const offering of offerings) {
      if (!offering.sku?.trim()) {
        throw new EntitlementException("PAYMENT_OFFERING_INVALID", "Offering sku is required");
      }
      if (seen.has(offering.sku)) {
        throw new EntitlementException(
          "VALIDATION_ERROR",
          `Duplicate offering sku ${offering.sku}`,
        );
      }
      seen.add(offering.sku);
      if (typeof offering.amountMinor !== "number" || offering.amountMinor <= 0) {
        throw new EntitlementException(
          "PAYMENT_OFFERING_INVALID",
          "Offering amountMinor must be a positive integer",
          { details: { sku: offering.sku, amountMinor: offering.amountMinor } },
        );
      }
      if (!Number.isInteger(offering.amountMinor)) {
        throw new EntitlementException(
          "PAYMENT_OFFERING_INVALID",
          "Offering amountMinor must be a positive integer",
          { details: { sku: offering.sku } },
        );
      }
      if (!offering.currency?.trim()) {
        throw new EntitlementException("PAYMENT_OFFERING_INVALID", "Offering currency is required");
      }
      if (!isBillingMarket(offering.market)) {
        throw new EntitlementException(
          "PAYMENT_OFFERING_INVALID",
          "Offering market must be CN or GLOBAL",
        );
      }
      const kind =
        offering.kind && isOfferingKind(offering.kind)
          ? offering.kind
          : offering.sku.includes(".course.")
            ? "course"
            : "subscription";
      if (!isBillingInterval(offering.interval)) {
        throw new EntitlementException(
          "PAYMENT_OFFERING_INVALID",
          "Offering interval must be month, year, or once",
        );
      }
      if (kind === "course") {
        if (offering.interval !== "once") {
          throw new EntitlementException(
            "PAYMENT_OFFERING_INVALID",
            "Course offerings require interval=once",
          );
        }
        if (!offering.resourceRef?.trim()) {
          throw new EntitlementException(
            "PAYMENT_OFFERING_INVALID",
            "Course offerings require resourceRef",
          );
        }
      } else if (kind === "subscription") {
        if (!isSubscriptionInterval(offering.interval)) {
          throw new EntitlementException(
            "PAYMENT_OFFERING_INVALID",
            "Subscription offerings require interval month or year",
          );
        }
        assertSellableOfferingPlan(offering.planCode);
        if (!isOfferingPlanCode(offering.planCode)) {
          throw new EntitlementException(
            "PAYMENT_OFFERING_INVALID",
            "Offering plan must be pro or ultra",
          );
        }
      }
      const product = byCode.get(offering.productCode);
      if (!product) {
        throw new EntitlementException("NOT_FOUND", `Unknown product ${offering.productCode}`, {
          productCode: offering.productCode,
        });
      }
      const active = offering.active !== false;
      if (active && !product.sellable) {
        throw new EntitlementException(
          "PRODUCT_NOT_SELLABLE",
          `Product ${offering.productCode} is not sellable`,
          { productCode: offering.productCode },
        );
      }
      rows.push({
        sku: offering.sku,
        productCode: offering.productCode,
        planCode: kind === "subscription" ? (offering.planCode as OfferingEntity["planCode"]) : null,
        interval: offering.interval as OfferingEntity["interval"],
        currency: offering.currency,
        amountMinor: offering.amountMinor,
        market: offering.market as OfferingEntity["market"],
        kind,
        resourceRef:
          kind === "course"
            ? offering.resourceRef!.trim()
            : kind === "ai_credit_pack"
              ? offering.resourceRef?.trim() || null
              : null,
        active,
      });
    }
    return rows;
  }

  async assertCurrentUltraSuperset(): Promise<void> {
    const products = await this.products.find({ where: { active: true } });
    const snapshots = [];
    for (const product of products) {
      const plans = await this.plans.find({ where: { productId: product.id, active: true } });
      const pro = plans.find((p) => p.code === "pro");
      const ultra = plans.find((p) => p.code === "ultra");
      if (!pro || !ultra) continue;
      const pfs = await this.planFeatures.find({
        where: { planId: In([pro.id, ultra.id]) },
        relations: { feature: true },
      });
      const toSnapshot = (planId: string): PlanFeatureSnapshot[] =>
        pfs
          .filter((row) => row.planId === planId)
          .map((row) => ({
            featureCode: row.feature.code,
            kind: row.feature.kind,
            effect: row.effect,
            limitValue: row.limitValue == null ? null : Number(row.limitValue),
          }));
      snapshots.push({
        productCode: product.code,
        pro: toSnapshot(pro.id),
        ultra: toSnapshot(ultra.id),
      });
    }
    assertUltraSupersetOfPro(snapshots);
  }
}
