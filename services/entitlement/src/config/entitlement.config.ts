import { registerAs } from "@nestjs/config";
import { parseCorsOrigins } from "../common/cors";
import {
  parsePaymentDeploymentMode,
  type PaymentDeploymentMode,
} from "../common/payment-deployment-mode";
import { parsePaymentsEnabled } from "../common/payments-enabled";
import {
  DEFAULT_LEGAL_POLICY_VERSION,
  parseOrderFulfilledTargets,
  parseTrialPurgeTargets,
  type OrderFulfilledTargetMap,
  type TrialPurgeTargetMap,
} from "../common/legal-policy";
import { parseAiCreditPolicy } from "../common/ai-credit-policy";
import { parsePublicKeyRing, type PublicKeyRing } from "../license/ed25519";

export interface EntitlementConfig {
  port: number;
  databaseUrl: string;
  authMode: "oidc" | "legacy" | "service";
  issuer?: string;
  audience?: string;
  jwksUri?: string;
  legacyJwtSecret?: string;
  serviceApiKey?: string;
  adminScopes: string[];
  cacheTtlSeconds: number;
  offlineGraceSeconds: number;
  nodeEnv: string;
  /** Opt-in TypeORM synchronize. Prefer migrations; never enable in production. */
  synchronize: boolean;
  migrationsRun: boolean;
  /** Pepper for hashing partner client secrets at rest. */
  partnerSecretPepper: string;
  /** JWT signing secret for partner M2M access tokens. */
  partnerTokenSecret: string;
  partnerTokenTtlSeconds: number;
  /** Inbound partner callback timestamp skew window (seconds). */
  partnerReplayWindowSeconds: number;
  /** Ed25519 public-key ring keyed by kid (public keys only). */
  licensePublicKeys: PublicKeyRing;
  /** Optional issuer private key path/PEM for admin issue API — never commit. */
  licensePrivateKey?: string;
  licenseDefaultKid?: string;
  outboxPollIntervalMs: number;
  outboxBatchSize: number;
  outboxMaxAttempts: number;
  /** Lease duration for claimed outbox rows (multi-instance SKIP LOCKED). */
  outboxLeaseSeconds: number;
  /** Stable worker identity stored on locked_by. */
  outboxWorkerId: string;
  /** Email via @luminaryworks/notification (optional). */
  smtpHost?: string;
  smtpPort: number;
  smtpUser?: string;
  smtpPass?: string;
  smtpSecure: boolean;
  smtpRequireTls: boolean;
  mailFrom?: string;
  notificationEmailEnabled: boolean;
  /** Current published legal bundle version. Trial ensure requires this accept. */
  legalPolicyVersion: string;
  /** Public HTTPS base for Terms / Privacy / Trial-deletion documents. */
  legalPublicBaseUrl: string;
  /** productCode → HTTPS/internal purge URL + HMAC secret. Empty object is valid. */
  trialPurgeTargets: TrialPurgeTargetMap;
  trialPurgeTimeoutMs: number;
  /** productCode → signed order.fulfilled ingress URL + HMAC secret. */
  orderFulfilledTargets: OrderFulfilledTargetMap;
  orderFulfilledTimeoutMs: number;
  /**
   * AI Platform internal base URL. Empty means deliverAiCredit no-ops (warn + sent)
   * so a lab without the ai profile does not dead-letter credit events.
   */
  /** C6 monthly point grants; 0 disables the scheduler. */
  aiCreditPeriodicIntervalMs: number;
  aiPlatformBaseUrl: string;
  /** Sent as x-service-key. Required to be non-empty only when aiPlatformBaseUrl is set. */
  aiPlatformInternalServiceKey: string;
  /** 32-byte hex/base64. Required in production when provider configs are enabled. */
  paymentConfigMasterKey?: string;
  /** Comma-separated IPs/CIDRs allowed to inject CF-IPCountry (CDN/Caddy). */
  paymentTrustedProxies: string[];
  /** Used when the peer is not a trusted proxy and no GeoIP DB is configured. */
  paymentGeoDefaultCountry: string | null;
  /** hosted = CN Alipay+manual; scopes_only = honor config market_scopes only. */
  paymentMarketPolicy: "hosted" | "scopes_only";
  paymentReconcilePendingMinutes: number;
  paymentCredentialRetiringHours: number;
  /**
   * When false, PaymentsModule is not registered (webhook/admin payment routes 404).
   * Default true. Private/on-prem deployments can ship without a PSP surface.
   */
  paymentsEnabled: boolean;
  paymentDeploymentMode: PaymentDeploymentMode;
  /** Merchant ids owned by LuminaryWorks. Tenant configs must not reuse them. */
  platformMerchantIds: string[];
  /**
   * Browser origins allowed to call this API with CORS.
   * Empty (the production default) closes CORS — same-origin / non-browser only.
   */
  corsOrigins: string[];
}

export default registerAs("entitlement", (): EntitlementConfig => {
  const nodeEnv = process.env.NODE_ENV ?? "development";
  const migrationsRun = process.env.ENTITLEMENT_MIGRATIONS_RUN === "true";
  const synchronizeExplicit = process.env.ENTITLEMENT_SYNCHRONIZE;
  const synchronize =
    synchronizeExplicit === "true"
      ? true
      : synchronizeExplicit === "false"
        ? false
        : nodeEnv === "development" && !migrationsRun;

  const legacyJwtSecret =
    process.env.ENTITLEMENT_LEGACY_JWT_SECRET ?? "dev-entitlement-secret-change-me";
  // Throws on a broken map so a typo cannot boot a process that skips every grant.
  parseAiCreditPolicy(process.env);

  return {
    port: Number(process.env.ENTITLEMENT_PORT ?? 3040),
    databaseUrl:
      process.env.ENTITLEMENT_DATABASE_URL ??
      "postgres://entitlement:CHANGE_ME@127.0.0.1:5433/entitlement",
    authMode: (process.env.ENTITLEMENT_AUTH_MODE as EntitlementConfig["authMode"]) ?? "legacy",
    issuer: process.env.ENTITLEMENT_OIDC_ISSUER ?? process.env.IDP_ISSUER,
    audience: process.env.ENTITLEMENT_OIDC_AUDIENCE ?? "https://entitlement.luminaryworks.dev",
    jwksUri: process.env.ENTITLEMENT_JWKS_URI,
    legacyJwtSecret,
    serviceApiKey: process.env.ENTITLEMENT_SERVICE_API_KEY,
    adminScopes: (process.env.ENTITLEMENT_ADMIN_SCOPES ?? "entitlement:admin")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    cacheTtlSeconds: Number(process.env.ENTITLEMENT_CACHE_TTL_SECONDS ?? 60),
    offlineGraceSeconds: Number(process.env.ENTITLEMENT_OFFLINE_GRACE_SECONDS ?? 0),
    nodeEnv,
    synchronize,
    migrationsRun,
    partnerSecretPepper: process.env.ENTITLEMENT_PARTNER_SECRET_PEPPER ?? legacyJwtSecret,
    partnerTokenSecret: process.env.ENTITLEMENT_PARTNER_TOKEN_SECRET ?? legacyJwtSecret,
    partnerTokenTtlSeconds: Number(process.env.ENTITLEMENT_PARTNER_TOKEN_TTL_SECONDS ?? 3600),
    partnerReplayWindowSeconds: Number(
      process.env.ENTITLEMENT_PARTNER_REPLAY_WINDOW_SECONDS ?? 300,
    ),
    licensePublicKeys: parsePublicKeyRing(process.env.ENTITLEMENT_LICENSE_PUBLIC_KEYS),
    licensePrivateKey: process.env.ENTITLEMENT_LICENSE_PRIVATE_KEY,
    licenseDefaultKid: process.env.ENTITLEMENT_LICENSE_DEFAULT_KID,
    outboxPollIntervalMs: Number(process.env.ENTITLEMENT_OUTBOX_POLL_MS ?? 5000),
    outboxBatchSize: Number(process.env.ENTITLEMENT_OUTBOX_BATCH_SIZE ?? 20),
    outboxMaxAttempts: Number(process.env.ENTITLEMENT_OUTBOX_MAX_ATTEMPTS ?? 8),
    outboxLeaseSeconds: Number(process.env.ENTITLEMENT_OUTBOX_LEASE_SECONDS ?? 60),
    outboxWorkerId:
      process.env.ENTITLEMENT_OUTBOX_WORKER_ID?.trim() ||
      `${process.env.HOSTNAME || process.env.COMPUTERNAME || "worker"}:${process.pid}`,
    smtpHost: process.env.SMTP_HOST,
    smtpPort: Number(process.env.SMTP_PORT ?? 587),
    smtpUser: process.env.SMTP_USER,
    smtpPass: process.env.SMTP_PASS,
    smtpSecure: process.env.SMTP_SECURE === "true",
    smtpRequireTls: process.env.SMTP_REQUIRE_TLS !== "false",
    mailFrom: process.env.MAIL_FROM_OFFICIAL ?? process.env.MAIL_FROM,
    notificationEmailEnabled: process.env.ENTITLEMENT_NOTIFY_EMAIL !== "false",
    legalPolicyVersion:
      process.env.ENTITLEMENT_LEGAL_POLICY_VERSION?.trim() || DEFAULT_LEGAL_POLICY_VERSION,
    legalPublicBaseUrl:
      process.env.ENTITLEMENT_LEGAL_PUBLIC_BASE_URL?.trim() ||
      "https://docs.luminaryworks.dev/legal",
    trialPurgeTargets: parseTrialPurgeTargets(process.env.ENTITLEMENT_TRIAL_PURGE_TARGETS),
    trialPurgeTimeoutMs: Number(process.env.ENTITLEMENT_TRIAL_PURGE_TIMEOUT_MS ?? 15000),
    orderFulfilledTargets: parseOrderFulfilledTargets(
      process.env.ENTITLEMENT_ORDER_FULFILLED_TARGETS,
    ),
    orderFulfilledTimeoutMs: Number(process.env.ENTITLEMENT_ORDER_FULFILLED_TIMEOUT_MS ?? 15000),
    aiCreditPeriodicIntervalMs: Number(process.env.ENTITLEMENT_AI_CREDIT_PERIODIC_MS ?? 3_600_000),
    aiPlatformBaseUrl: process.env.AI_PLATFORM_BASE_URL?.trim() ?? "",
    aiPlatformInternalServiceKey: process.env.AI_PLATFORM_INTERNAL_SERVICE_KEY?.trim() ?? "",
    paymentConfigMasterKey: process.env.PAYMENT_CONFIG_MASTER_KEY?.trim() || undefined,
    paymentTrustedProxies: (process.env.PAYMENT_TRUSTED_PROXIES ?? "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
    paymentGeoDefaultCountry: process.env.PAYMENT_GEO_DEFAULT_COUNTRY?.trim().toUpperCase() || null,
    paymentMarketPolicy:
      process.env.PAYMENT_MARKET_POLICY === "scopes_only" ? "scopes_only" : "hosted",
    paymentReconcilePendingMinutes: Number(process.env.PAYMENT_RECONCILE_PENDING_MINUTES ?? 5),
    paymentCredentialRetiringHours: Number(process.env.PAYMENT_CREDENTIAL_RETIRING_HOURS ?? 48),
    paymentDeploymentMode: parsePaymentDeploymentMode(process.env.PAYMENT_DEPLOYMENT_MODE),
    platformMerchantIds: (process.env.PAYMENT_PLATFORM_MERCHANT_IDS ?? "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
    paymentsEnabled:
      parsePaymentDeploymentMode(process.env.PAYMENT_DEPLOYMENT_MODE) === "disabled"
        ? false
        : parsePaymentsEnabled(process.env.PAYMENTS_ENABLED),
    // Browser origins allowed to call Entitlement. Control Console checkout admin uses this.
    corsOrigins: parseCorsOrigins(process.env.ENTITLEMENT_CORS_ORIGINS),
  };
});
