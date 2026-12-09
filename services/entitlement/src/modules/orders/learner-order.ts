import type { OrderEntity } from "../../database/entities/order.entity";

/** Fields a signed-in buyer may see. Omits subject, return URL, provider ref, and raw metadata. */
export type LearnerOrder = {
  id: string;
  status: string;
  productCode: string | null;
  planCode: string | null;
  offeringSku: string | null;
  interval: string | null;
  amountCents: number;
  amountMinor: number;
  currency: string;
  paymentProvider: string;
  kind: string | null;
  resourceRef: string | null;
  createdAt: string;
  updatedAt: string;
};

export function toLearnerOrder(order: OrderEntity): LearnerOrder {
  const meta = order.metadata ?? {};
  const kind = typeof meta.offeringKind === "string" ? meta.offeringKind : null;
  return {
    id: order.id,
    status: order.status,
    productCode: order.productCode,
    planCode: order.planCode,
    offeringSku: order.offeringSku,
    interval: order.interval,
    amountCents: order.amountCents,
    amountMinor: order.amountCents,
    currency: order.currency,
    paymentProvider: order.paymentProvider,
    kind,
    resourceRef: resourceRefOf(meta.resourceRef),
    createdAt: instantOf(order.createdAt),
    updatedAt: instantOf(order.updatedAt),
  };
}

function resourceRefOf(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function instantOf(value: Date | string | null | undefined): string {
  if (value instanceof Date) return value.toISOString();
  if (!value) return "";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toISOString();
}
