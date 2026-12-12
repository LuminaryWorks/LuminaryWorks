import type { BillingMarket } from "./catalog-pricing";
import {
  CN_HOSTED_ALLOWLIST,
  isCryptoProvider,
  isProviderId,
  type PaymentMarketPolicy,
  type ProviderId,
} from "./payment-providers";

export interface RoutableProviderConfig {
  id: string;
  providerId: string;
  enabled: boolean;
  status: string;
  marketScopes: string[];
  currencies: string[];
  priority: number;
  healthy: boolean;
  /**
   * Product codes (`metadata.productCodes`) this config may collect for.
   * Empty / omitted = shared default for every product.
   */
  productCodes?: string[];
}

export type ProviderRouteRejectCode =
  | "PAYMENT_PROVIDER_UNAVAILABLE"
  | "PAYMENT_PROVIDER_FORBIDDEN_MARKET";

export interface ProviderRouteDecision {
  allowed: RoutableProviderConfig[];
  rejected: Array<{
    configId: string;
    providerId: string;
    code: ProviderRouteRejectCode;
    reason: string;
  }>;
}

export function cryptoCountryBlocked(input: {
  ipCountry: string | null;
  billingCountry: string | null;
}): boolean {
  if (input.ipCountry === "CN" || input.billingCountry === "CN") return true;
  return false;
}

export function cryptoCheckoutAllowed(input: {
  ipCountry: string | null;
  billingCountry: string | null;
}): boolean {
  if (cryptoCountryBlocked(input)) return false;
  if (!input.billingCountry) return false;
  return input.billingCountry !== "CN";
}

/** Read `metadata.productCodes` from a provider config row. Lenient: bad values are ignored. */
export function readConfigProductCodes(metadata: unknown): string[] {
  if (!metadata || typeof metadata !== "object") return [];
  const raw = (metadata as Record<string, unknown>).productCodes;
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const code = item.trim().toLowerCase();
    if (code && !out.includes(code)) out.push(code);
  }
  return out;
}

/**
 * Per-product merchant stores: a config scoped to `productCodes` wins over the
 * shared (unscoped) config of the same provider for that product, and is never
 * used for other products.
 */
export function scopeConfigsToProduct(
  configs: RoutableProviderConfig[],
  productCode: string | null | undefined,
): RoutableProviderConfig[] {
  const code = productCode?.trim().toLowerCase();
  if (!code) return configs;
  const eligible = configs.filter((config) => {
    const scoped = config.productCodes ?? [];
    return scoped.length === 0 || scoped.includes(code);
  });
  const scopedProviders = new Set(
    eligible
      .filter((config) => (config.productCodes ?? []).length > 0)
      .map((config) => config.providerId),
  );
  return eligible.filter(
    (config) => (config.productCodes ?? []).length > 0 || !scopedProviders.has(config.providerId),
  );
}

export function selectAvailableProviders(input: {
  configs: RoutableProviderConfig[];
  /** Order / catalog product. Omit to list every config (methods preview). */
  productCode?: string | null;
  market: BillingMarket;
  /** Omit or blank to list every currency the provider config supports. Checkout still uses the order currency. */
  currency?: string | null;
  ipCountry: string | null;
  billingCountry: string | null;
  marketPolicy: PaymentMarketPolicy;
}): ProviderRouteDecision {
  const allowed: RoutableProviderConfig[] = [];
  const rejected: ProviderRouteDecision["rejected"] = [];
  const sorted = [...scopeConfigsToProduct(input.configs, input.productCode)].sort(
    (a, b) => a.priority - b.priority || a.providerId.localeCompare(b.providerId),
  );

  for (const config of sorted) {
    if (!config.enabled || config.status === "disabled" || !config.healthy) {
      rejected.push({
        configId: config.id,
        providerId: config.providerId,
        code: "PAYMENT_PROVIDER_UNAVAILABLE",
        reason: "Provider config is not operationally enabled",
      });
      continue;
    }
    if (!isProviderId(config.providerId)) {
      rejected.push({
        configId: config.id,
        providerId: config.providerId,
        code: "PAYMENT_PROVIDER_UNAVAILABLE",
        reason: "Unknown provider",
      });
      continue;
    }
    if (
      config.marketScopes.length > 0 &&
      !config.marketScopes.includes(input.market) &&
      input.marketPolicy === "scopes_only"
    ) {
      rejected.push({
        configId: config.id,
        providerId: config.providerId,
        code: "PAYMENT_PROVIDER_FORBIDDEN_MARKET",
        reason: "Market is outside configured scopes",
      });
      continue;
    }
    const currency = input.currency?.trim().toUpperCase() || "";
    if (
      currency &&
      config.currencies.length > 0 &&
      !config.currencies.some((item) => item.toUpperCase() === currency)
    ) {
      rejected.push({
        configId: config.id,
        providerId: config.providerId,
        code: "PAYMENT_PROVIDER_UNAVAILABLE",
        reason: "Currency is not supported by this provider config",
      });
      continue;
    }
    if (input.marketPolicy === "hosted" && input.market === "CN") {
      if (!(CN_HOSTED_ALLOWLIST as readonly string[]).includes(config.providerId)) {
        rejected.push({
          configId: config.id,
          providerId: config.providerId,
          code: "PAYMENT_PROVIDER_FORBIDDEN_MARKET",
          reason:
            "Hosted CN market allows Alipay, WeChat Pay, UnionPay, mock (lab), and manual once enabled",
        });
        continue;
      }
    }
    if (isCryptoProvider(config.providerId) && !cryptoCheckoutAllowed(input)) {
      rejected.push({
        configId: config.id,
        providerId: config.providerId,
        code: "PAYMENT_PROVIDER_FORBIDDEN_MARKET",
        reason: "Crypto providers require a non-CN IP and a persisted non-CN billing country",
      });
      continue;
    }
    allowed.push(config);
  }

  return { allowed, rejected };
}

export function pickProvider(input: { allowed: RoutableProviderConfig[]; hint?: string | null }): {
  config: RoutableProviderConfig | null;
  hintForbidden: boolean;
} {
  if (input.allowed.length === 0) return { config: null, hintForbidden: false };
  if (input.hint) {
    const hinted = input.allowed.find((item) => item.providerId === input.hint);
    if (hinted) return { config: hinted, hintForbidden: false };
  }
  return { config: input.allowed[0] ?? null, hintForbidden: false };
}

export function hintForbiddenInDecision(
  decision: ProviderRouteDecision,
  hint: string | undefined | null,
): boolean {
  if (!hint) return false;
  return decision.rejected.some(
    (item) => item.providerId === hint && item.code === "PAYMENT_PROVIDER_FORBIDDEN_MARKET",
  );
}

export type { ProviderId };
