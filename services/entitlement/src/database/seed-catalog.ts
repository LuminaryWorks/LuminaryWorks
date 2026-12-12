import type { MeteringMode, PlanCode, QuotaPeriod, TrialPolicy } from "../common/constants";

export type FeatureSeed = {
  code: string;
  name: string;
  kind: "bool" | "quota";
  quotaPeriod?: QuotaPeriod;
  quotaMerge?: "max" | "sum";
  meteringMode?: MeteringMode;
};

export type PlanSeed = {
  code: PlanCode;
  name: string;
  rank: number;
  features: Array<{
    code: string;
    effect?: "allow" | "deny";
    limitValue?: number;
  }>;
};

export type ProductSeed = {
  code: string;
  name: string;
  trialPolicy: TrialPolicy;
  sellable: boolean;
  features: FeatureSeed[];
  plans: PlanSeed[];
};

/** Cross-product commerce gates on DoerFlow. Not protocol fee / Escrow / Gas. */
export const DOERFLOW_INTEGRATION_FEATURE_CODES = {
  providerRegister: "integration.provider.register",
  eventSubmit: "integration.event.submit",
  eventMonthly: "integration.event.monthly",
  apiMonthly: "integration.api.monthly",
} as const;

export const DOERFLOW_INTEGRATION_WRITE_CODES = [
  DOERFLOW_INTEGRATION_FEATURE_CODES.providerRegister,
  DOERFLOW_INTEGRATION_FEATURE_CODES.eventSubmit,
] as const;

export const DATALUMINARY_ANALYTICAL_FEATURES = {
  sharedDemo: "analytical.shared_demo",
  dedicatedService: "analytical.dedicated_service",
  storageBytes: "analytical.storage.bytes",
} as const;

/**
 * Integration writes stay off ToC (Pro/Ultra) until the commerce path is ready.
 * Enterprise / manual grants may attach them. Do not use deny on Pro — deny would
 * override an Ultra/Enterprise union.
 */
export const DOERFLOW_INTEGRATION_QUOTAS = {
  enterprise: { eventMonthly: 100_000, apiMonthly: 10_000_000 },
} as const;

/**
 * Paid plans keep calendar-month task/API caps because the subscription renews.
 * DoerFlow has no Trial plan (`trialPolicy: disabled`).
 */
export const DOERFLOW_PLAN_LIMITS = {
  pro: { agents: 3, taskPublishMonthly: 20, apiRequestMonthly: 5_000 },
  ultra: { agents: 10, taskPublishMonthly: 100, apiRequestMonthly: 20_000 },
  enterprise: { agents: 10_000, taskPublishMonthly: 100_000, apiRequestMonthly: 10_000_000 },
} as const;

/** Implemented ToC capabilities. Do not advertise these on Pro/Ultra checkout. */
export const DOERFLOW_TOC_UNSOLD_FEATURE_CODES = [
  "ai.strategy.run",
  "settlement.merkle_batch",
  "admin.ops.read",
  ...DOERFLOW_INTEGRATION_WRITE_CODES,
] as const;

export const DOERFLOW_TOC_DISPLAY_FEATURE_CODES = [
  "agent.publish",
  "skill.register",
  "task.publish",
  "agent.limit",
  "task.publish.monthly",
  "api.request.monthly",
] as const;

const DOERFLOW_INTEGRATION_FEATURES: FeatureSeed[] = [
  {
    code: DOERFLOW_INTEGRATION_FEATURE_CODES.providerRegister,
    name: "Register integration providers",
    kind: "bool",
  },
  {
    code: DOERFLOW_INTEGRATION_FEATURE_CODES.eventSubmit,
    name: "Submit integration events",
    kind: "bool",
  },
  {
    code: DOERFLOW_INTEGRATION_FEATURE_CODES.eventMonthly,
    name: "Monthly integration events",
    kind: "quota",
    quotaPeriod: "calendar_month",
  },
  {
    code: DOERFLOW_INTEGRATION_FEATURE_CODES.apiMonthly,
    name: "Monthly integration API requests",
    kind: "quota",
    quotaPeriod: "calendar_month",
  },
];

export function doerflowIntegrationPlanFeatures(
  tier: "pro" | "ultra" | keyof typeof DOERFLOW_INTEGRATION_QUOTAS,
) {
  if (tier !== "enterprise") return [];
  const quotas = DOERFLOW_INTEGRATION_QUOTAS[tier];
  return [
    { code: DOERFLOW_INTEGRATION_FEATURE_CODES.providerRegister },
    { code: DOERFLOW_INTEGRATION_FEATURE_CODES.eventSubmit },
    {
      code: DOERFLOW_INTEGRATION_FEATURE_CODES.eventMonthly,
      limitValue: quotas.eventMonthly,
    },
    {
      code: DOERFLOW_INTEGRATION_FEATURE_CODES.apiMonthly,
      limitValue: quotas.apiMonthly,
    },
  ];
}

const MIB = 1024 * 1024;
const GIB = 1024 * 1024 * 1024;

/** Object / analytical storage seeds. Conservative Hosted defaults, not market research. */
export const STORAGE_BYTE_LIMITS = {
  dataluminary: {
    object: {
      // 7-day Trial is Pro-equivalent (D-TRIAL-1). planCode stays `trial`.
      trial: 10 * GIB,
      pro: 10 * GIB,
      ultra: 100 * GIB,
      enterprise: 1024 * GIB,
    },
    analytical: {
      trial: 5 * GIB,
      pro: 5 * GIB,
      ultra: 50 * GIB,
      enterprise: 500 * GIB,
    },
  },
  vistaremote: {
    recording: {
      // VistaRemote spec/membership-and-ai-points-spec.md §3 (SPEC-MEMB-001)
      trial: 10 * GIB,
      pro: 10 * GIB,
      ultra: 100 * GIB,
      enterprise: 1024 * GIB,
    },
  },
  blockyedu: {
    object: {
      trial: 50 * MIB,
      pro: 50 * MIB,
      ultra: 250 * MIB,
      enterprise: 2 * GIB,
    },
  },
  vistacast: {
    recording: {
      // VistaCast spec/membership-and-ai-points-spec.md §3 (SPEC-MEMB-002)
      trial: 2 * GIB,
      pro: 2 * GIB,
      ultra: 10 * GIB,
      enterprise: 50 * GIB,
    },
  },
} as const;

/**
 * Canonical concurrent remote-session gauge (not org member seats).
 * Alias (docs/local shadow only): `session.concurrent`. Seed primary key is `remote.session`.
 */
export const VISTAREMOTE_SESSION_FEATURE_CODE = "remote.session";

/**
 * VistaRemote ToC gauges. Trial matches Pro on device.limit and remote.session.
 * `ai.cloud_infer`, `recording.sfu_server`, and `telemetry.enterprise` stay enterprise/manual only.
 */
export const VISTAREMOTE_PLAN_LIMITS = {
  trial: { devices: 5, concurrentSessions: 4 },
  pro: { devices: 5, concurrentSessions: 4 },
  ultra: { devices: 25, concurrentSessions: 10 },
  enterprise: { devices: 500, concurrentSessions: 500 },
} as const;

export const VISTAREMOTE_ENTERPRISE_ONLY_FEATURES = [
  "ai.cloud_infer",
  "recording.sfu_server",
  "telemetry.enterprise",
] as const;

/**
 * VistaCast ToC gauges (SPEC-MEMB-002 §3). Trial (7 days) matches Pro limits.
 * Pro / Ultra / Trial get Cloud Bridge (point-metered via AI Platform).
 * Face/staff/fall/smoke and production CV stay ungranted on ToC.
 */
export const VISTACAST_PLAN_LIMITS = {
  trial: { cameras: 4, sites: 1, previewConcurrent: 2, eventRetentionDays: 7 },
  pro: { cameras: 4, sites: 1, previewConcurrent: 2, eventRetentionDays: 14 },
  ultra: { cameras: 16, sites: 3, previewConcurrent: 4, eventRetentionDays: 30 },
  enterprise: { cameras: 50, sites: 20, previewConcurrent: 8, eventRetentionDays: 90 },
} as const;

export const VISTACAST_TOC_BOOL_FEATURES = ["visual.event", "preview.p2p", "cloud.bridge"] as const;

export const VISTACAST_UNGRANTED_FEATURES = [
  "cv.face",
  "cv.staff",
  "cv.fall",
  "cv.smoke",
  "cv.production",
] as const;

/**
 * SyncroBrain ToC gauges/counters (SPEC-MEMB-003 §3). Trial (7 days) is a small
 * Pro: same features, fewer devices. HA and DoerFlow commerce stay ungranted.
 * AI Copilot goes to every plan; Autopilot (autonomous commands) to Ultra and up.
 */
export const SYNCROBRAIN_PLAN_LIMITS = {
  trial: { devices: 5, telemetryPointsDaily: 20_000, telemetryRetentionDays: 7 },
  pro: { devices: 20, telemetryPointsDaily: 100_000, telemetryRetentionDays: 30 },
  ultra: { devices: 100, telemetryPointsDaily: 1_000_000, telemetryRetentionDays: 90 },
  enterprise: { devices: 500, telemetryPointsDaily: 10_000_000, telemetryRetentionDays: 365 },
} as const;

export const SYNCROBRAIN_TOC_BOOL_FEATURES = ["console", "mqtt", "ai.copilot"] as const;

/** Autonomous AI that dispatches device commands: Ultra and Enterprise only. */
export const SYNCROBRAIN_AUTOPILOT_PLANS = ["ultra", "enterprise"] as const;

export const SYNCROBRAIN_UNGRANTED_FEATURES = ["ha", "doerflow.commerce"] as const;

/**
 * Trial lasts 7 days, so its code and voice budgets are one lifetime pool
 * for that window. Paid Pro keeps a calendar-day code cap and a calendar-month
 * voice cap because the subscription renews.
 */
export const BLOCKYEDU_PLAN_LIMITS = {
  trial: { students: 5, artifacts: 10, codeRuns: 20 * 7, voiceSeconds: 600 },
  pro: { students: 5, artifacts: 10, codeDaily: 20, voiceMonthlySeconds: 600 },
  ultra: { students: 20, artifacts: 50, codeDaily: 80, voiceMonthlySeconds: 1800 },
  enterprise: { students: 200, artifacts: 200, codeDaily: 400, voiceMonthlySeconds: 7200 },
} as const;

function vistacastPlan(code: "trial" | "pro" | "ultra" | "enterprise", name: string, rank: number) {
  const limits = VISTACAST_PLAN_LIMITS[code];
  return {
    code,
    name,
    rank,
    features: [
      { code: "visual.event" },
      { code: "preview.p2p" },
      { code: "cloud.bridge" },
      { code: "camera.limit", limitValue: limits.cameras },
      { code: "site.limit", limitValue: limits.sites },
      { code: "preview.concurrent", limitValue: limits.previewConcurrent },
      { code: "event.retention.days", limitValue: limits.eventRetentionDays },
      {
        code: "recording.storage.bytes",
        limitValue: STORAGE_BYTE_LIMITS.vistacast.recording[code],
      },
    ],
  };
}

function syncrobrainPlan(
  code: "trial" | "pro" | "ultra" | "enterprise",
  name: string,
  rank: number,
) {
  const limits = SYNCROBRAIN_PLAN_LIMITS[code];
  const autopilot = (SYNCROBRAIN_AUTOPILOT_PLANS as readonly string[]).includes(code);
  return {
    code,
    name,
    rank,
    features: [
      { code: "console" },
      { code: "mqtt" },
      { code: "ai.copilot" },
      ...(autopilot ? [{ code: "ai.autopilot" }] : []),
      { code: "device.limit", limitValue: limits.devices },
      { code: "telemetry.points.daily", limitValue: limits.telemetryPointsDaily },
      { code: "telemetry.retention.days", limitValue: limits.telemetryRetentionDays },
    ],
  };
}

export const CATALOG: ProductSeed[] = [
  {
    code: "vistaremote",
    name: "VistaRemote",
    trialPolicy: "standard_7d",
    sellable: true,
    features: [
      { code: "webrtc.sfu", name: "WebRTC SFU", kind: "bool" },
      { code: "recording", name: "Recording", kind: "bool" },
      {
        code: "ai.recording_summarize",
        name: "AI recording summarize",
        kind: "bool",
      },
      { code: "ai.cloud_infer", name: "AI cloud infer", kind: "bool" },
      {
        code: "recording.sfu_server",
        name: "SFU server recording",
        kind: "bool",
      },
      {
        code: "telemetry.enterprise",
        name: "Enterprise telemetry",
        kind: "bool",
      },
      {
        code: "batch.remote",
        name: "Batch remote control",
        kind: "bool",
      },
      {
        code: "device.limit",
        name: "Device limit",
        kind: "quota",
        quotaPeriod: "lifetime",
        meteringMode: "gauge",
      },
      {
        // Canonical code `remote.session`; alias `session.concurrent` is not a catalog key.
        code: VISTAREMOTE_SESSION_FEATURE_CODE,
        name: "Concurrent remote sessions",
        kind: "quota",
        quotaPeriod: "concurrent",
        meteringMode: "gauge",
      },
      {
        code: "recording.storage.bytes",
        name: "Recording storage bytes",
        kind: "quota",
        quotaPeriod: "lifetime",
        meteringMode: "gauge",
      },
    ],
    plans: [
      {
        code: "trial",
        name: "Trial",
        rank: 1,
        features: [
          { code: "webrtc.sfu" },
          { code: "recording" },
          { code: "ai.recording_summarize" },
          { code: "batch.remote" },
          { code: "device.limit", limitValue: VISTAREMOTE_PLAN_LIMITS.trial.devices },
          {
            code: VISTAREMOTE_SESSION_FEATURE_CODE,
            limitValue: VISTAREMOTE_PLAN_LIMITS.trial.concurrentSessions,
          },
          {
            code: "recording.storage.bytes",
            limitValue: STORAGE_BYTE_LIMITS.vistaremote.recording.trial,
          },
        ],
      },
      {
        code: "pro",
        name: "Pro",
        rank: 2,
        features: [
          { code: "webrtc.sfu" },
          { code: "recording" },
          { code: "ai.recording_summarize" },
          { code: "batch.remote" },
          { code: "device.limit", limitValue: VISTAREMOTE_PLAN_LIMITS.pro.devices },
          {
            code: VISTAREMOTE_SESSION_FEATURE_CODE,
            limitValue: VISTAREMOTE_PLAN_LIMITS.pro.concurrentSessions,
          },
          {
            code: "recording.storage.bytes",
            limitValue: STORAGE_BYTE_LIMITS.vistaremote.recording.pro,
          },
        ],
      },
      {
        code: "ultra",
        name: "Ultra",
        rank: 3,
        features: [
          { code: "webrtc.sfu" },
          { code: "recording" },
          { code: "ai.recording_summarize" },
          { code: "batch.remote" },
          { code: "device.limit", limitValue: VISTAREMOTE_PLAN_LIMITS.ultra.devices },
          {
            code: VISTAREMOTE_SESSION_FEATURE_CODE,
            limitValue: VISTAREMOTE_PLAN_LIMITS.ultra.concurrentSessions,
          },
          {
            code: "recording.storage.bytes",
            limitValue: STORAGE_BYTE_LIMITS.vistaremote.recording.ultra,
          },
        ],
      },
      {
        code: "enterprise",
        name: "Enterprise",
        rank: 4,
        features: [
          { code: "webrtc.sfu" },
          { code: "recording" },
          { code: "ai.recording_summarize" },
          { code: "ai.cloud_infer" },
          { code: "recording.sfu_server" },
          { code: "telemetry.enterprise" },
          { code: "batch.remote" },
          { code: "device.limit", limitValue: VISTAREMOTE_PLAN_LIMITS.enterprise.devices },
          {
            code: VISTAREMOTE_SESSION_FEATURE_CODE,
            limitValue: VISTAREMOTE_PLAN_LIMITS.enterprise.concurrentSessions,
          },
          {
            code: "recording.storage.bytes",
            limitValue: STORAGE_BYTE_LIMITS.vistaremote.recording.enterprise,
          },
        ],
      },
    ],
  },
  {
    code: "blockyedu",
    name: "BlockyEdu",
    trialPolicy: "standard_7d",
    sellable: true,
    features: [
      { code: "code.execute.pro", name: "Pro code execute", kind: "bool" },
      { code: "ai.copilot", name: "AI copilot", kind: "bool" },
      { code: "ai.tutor", name: "AI tutor", kind: "bool" },
      { code: "ai.voice", name: "AI speaking classroom", kind: "bool" },
      {
        code: "ai.agent",
        name: "AI coding agent (not commercially ready)",
        kind: "bool",
      },
      {
        code: "ai.assessment",
        name: "AI assessment (not commercially ready)",
        kind: "bool",
      },
      {
        code: "ai.voice.trial.seconds",
        name: "Speaking trial seconds",
        kind: "quota",
        quotaPeriod: "lifetime",
        quotaMerge: "max",
      },
      {
        code: "ai.voice.monthly.seconds",
        name: "Speaking monthly seconds",
        kind: "quota",
        quotaPeriod: "calendar_month",
        quotaMerge: "max",
      },
      {
        code: "ai.voice.purchased.seconds",
        name: "Speaking purchased seconds",
        kind: "quota",
        quotaPeriod: "lifetime",
        quotaMerge: "sum",
      },
      {
        code: "student.limit",
        name: "Student seats",
        kind: "quota",
        quotaPeriod: "lifetime",
        meteringMode: "gauge",
      },
      {
        code: "artifact.count",
        name: "Artifact count",
        kind: "quota",
        quotaPeriod: "lifetime",
        meteringMode: "gauge",
      },
      {
        code: "storage.bytes",
        name: "Object storage bytes",
        kind: "quota",
        quotaPeriod: "lifetime",
        meteringMode: "gauge",
      },
      {
        code: "code.execute.daily",
        name: "Daily cloud code runs",
        kind: "quota",
        quotaPeriod: "calendar_day",
      },
      {
        code: "code.execute.trial",
        name: "Cloud code runs for the 7-day trial",
        kind: "quota",
        quotaPeriod: "lifetime",
      },
    ],
    plans: [
      {
        code: "trial",
        name: "Trial",
        rank: 1,
        features: [
          { code: "code.execute.pro" },
          { code: "ai.copilot" },
          { code: "ai.voice" },
          {
            code: "ai.voice.trial.seconds",
            limitValue: BLOCKYEDU_PLAN_LIMITS.trial.voiceSeconds,
          },
          { code: "student.limit", limitValue: BLOCKYEDU_PLAN_LIMITS.trial.students },
          { code: "artifact.count", limitValue: BLOCKYEDU_PLAN_LIMITS.trial.artifacts },
          { code: "storage.bytes", limitValue: STORAGE_BYTE_LIMITS.blockyedu.object.trial },
          { code: "code.execute.trial", limitValue: BLOCKYEDU_PLAN_LIMITS.trial.codeRuns },
        ],
      },
      {
        code: "pro",
        name: "Pro",
        rank: 2,
        features: [
          { code: "code.execute.pro" },
          { code: "ai.copilot" },
          { code: "ai.voice" },
          {
            code: "ai.voice.monthly.seconds",
            limitValue: BLOCKYEDU_PLAN_LIMITS.pro.voiceMonthlySeconds,
          },
          { code: "student.limit", limitValue: BLOCKYEDU_PLAN_LIMITS.pro.students },
          { code: "artifact.count", limitValue: BLOCKYEDU_PLAN_LIMITS.pro.artifacts },
          { code: "storage.bytes", limitValue: STORAGE_BYTE_LIMITS.blockyedu.object.pro },
          { code: "code.execute.daily", limitValue: BLOCKYEDU_PLAN_LIMITS.pro.codeDaily },
        ],
      },
      {
        code: "ultra",
        name: "Ultra",
        rank: 3,
        features: [
          { code: "code.execute.pro" },
          { code: "ai.copilot" },
          { code: "ai.tutor" },
          { code: "ai.voice" },
          {
            code: "ai.voice.monthly.seconds",
            limitValue: BLOCKYEDU_PLAN_LIMITS.ultra.voiceMonthlySeconds,
          },
          { code: "student.limit", limitValue: BLOCKYEDU_PLAN_LIMITS.ultra.students },
          { code: "artifact.count", limitValue: BLOCKYEDU_PLAN_LIMITS.ultra.artifacts },
          { code: "storage.bytes", limitValue: STORAGE_BYTE_LIMITS.blockyedu.object.ultra },
          { code: "code.execute.daily", limitValue: BLOCKYEDU_PLAN_LIMITS.ultra.codeDaily },
        ],
      },
      {
        code: "enterprise",
        name: "Enterprise",
        rank: 4,
        features: [
          { code: "code.execute.pro" },
          { code: "ai.copilot" },
          { code: "ai.tutor" },
          { code: "ai.voice" },
          {
            code: "ai.voice.monthly.seconds",
            limitValue: BLOCKYEDU_PLAN_LIMITS.enterprise.voiceMonthlySeconds,
          },
          { code: "student.limit", limitValue: BLOCKYEDU_PLAN_LIMITS.enterprise.students },
          { code: "artifact.count", limitValue: BLOCKYEDU_PLAN_LIMITS.enterprise.artifacts },
          {
            code: "storage.bytes",
            limitValue: STORAGE_BYTE_LIMITS.blockyedu.object.enterprise,
          },
          { code: "code.execute.daily", limitValue: BLOCKYEDU_PLAN_LIMITS.enterprise.codeDaily },
        ],
      },
    ],
  },
  {
    code: "dataluminary",
    name: "DataLuminary",
    trialPolicy: "standard_7d",
    sellable: true,
    features: [
      { code: "dashboard.export", name: "Dashboard export", kind: "bool" },
      { code: "ai.analysis", name: "AI analysis", kind: "bool" },
      {
        code: "space.count",
        name: "Space count",
        kind: "quota",
        quotaPeriod: "lifetime",
        meteringMode: "gauge",
      },
      {
        code: "dashboard.count",
        name: "Dashboard count",
        kind: "quota",
        quotaPeriod: "lifetime",
        meteringMode: "gauge",
      },
      {
        code: "dataset.count",
        name: "Dataset count",
        kind: "quota",
        quotaPeriod: "lifetime",
        meteringMode: "gauge",
      },
      {
        code: "sync.task.count",
        name: "Sync task count",
        kind: "quota",
        quotaPeriod: "lifetime",
        meteringMode: "gauge",
      },
      {
        code: "storage.bytes",
        name: "Object storage bytes",
        kind: "quota",
        quotaPeriod: "lifetime",
        meteringMode: "gauge",
      },
      {
        code: "analytical.storage.bytes",
        name: "Analytical storage bytes",
        kind: "quota",
        quotaPeriod: "lifetime",
        meteringMode: "gauge",
      },
      {
        code: DATALUMINARY_ANALYTICAL_FEATURES.sharedDemo,
        name: "Shared Doris demonstration Pilot",
        kind: "bool",
      },
      {
        code: DATALUMINARY_ANALYTICAL_FEATURES.dedicatedService,
        name: "Dedicated Doris service",
        kind: "bool",
      },
      {
        code: "sync.run.daily",
        name: "Daily sync runs",
        kind: "quota",
        quotaPeriod: "calendar_day",
      },
    ],
    plans: [
      {
        code: "trial",
        name: "Trial",
        rank: 1,
        features: [
          { code: "dashboard.export" },
          { code: "ai.analysis" },
          { code: "space.count", limitValue: 5 },
          { code: "dashboard.count", limitValue: 50 },
          { code: "dataset.count", limitValue: 50 },
          { code: "sync.task.count", limitValue: 20 },
          { code: "storage.bytes", limitValue: STORAGE_BYTE_LIMITS.dataluminary.object.trial },
          {
            code: "analytical.storage.bytes",
            limitValue: STORAGE_BYTE_LIMITS.dataluminary.analytical.trial,
          },
          { code: DATALUMINARY_ANALYTICAL_FEATURES.sharedDemo },
          { code: "sync.run.daily", limitValue: 500 },
        ],
      },
      {
        code: "pro",
        name: "Pro",
        rank: 2,
        features: [
          { code: "dashboard.export" },
          { code: "ai.analysis" },
          { code: "space.count", limitValue: 5 },
          { code: "dashboard.count", limitValue: 50 },
          { code: "dataset.count", limitValue: 50 },
          { code: "sync.task.count", limitValue: 20 },
          { code: "storage.bytes", limitValue: STORAGE_BYTE_LIMITS.dataluminary.object.pro },
          {
            code: "analytical.storage.bytes",
            limitValue: STORAGE_BYTE_LIMITS.dataluminary.analytical.pro,
          },
          { code: DATALUMINARY_ANALYTICAL_FEATURES.sharedDemo },
          { code: "sync.run.daily", limitValue: 500 },
        ],
      },
      {
        code: "ultra",
        name: "Ultra",
        rank: 3,
        features: [
          { code: "dashboard.export" },
          { code: "ai.analysis" },
          { code: "space.count", limitValue: 20 },
          { code: "dashboard.count", limitValue: 200 },
          { code: "dataset.count", limitValue: 200 },
          { code: "sync.task.count", limitValue: 100 },
          { code: "storage.bytes", limitValue: STORAGE_BYTE_LIMITS.dataluminary.object.ultra },
          {
            code: "analytical.storage.bytes",
            limitValue: STORAGE_BYTE_LIMITS.dataluminary.analytical.ultra,
          },
          { code: DATALUMINARY_ANALYTICAL_FEATURES.sharedDemo },
          { code: "sync.run.daily", limitValue: 5000 },
        ],
      },
      {
        code: "enterprise",
        name: "Enterprise",
        rank: 4,
        features: [
          { code: "dashboard.export" },
          { code: "ai.analysis" },
          { code: "space.count", limitValue: 200 },
          { code: "dashboard.count", limitValue: 2000 },
          { code: "dataset.count", limitValue: 2000 },
          { code: "sync.task.count", limitValue: 1000 },
          {
            code: "storage.bytes",
            limitValue: STORAGE_BYTE_LIMITS.dataluminary.object.enterprise,
          },
          {
            code: "analytical.storage.bytes",
            limitValue: STORAGE_BYTE_LIMITS.dataluminary.analytical.enterprise,
          },
          { code: DATALUMINARY_ANALYTICAL_FEATURES.sharedDemo },
          { code: DATALUMINARY_ANALYTICAL_FEATURES.dedicatedService },
          { code: "sync.run.daily", limitValue: 50_000 },
        ],
      },
    ],
  },
  {
    code: "doerflow",
    name: "DoerFlow",
    // Spec: DoerFlow has no Trial (partners.md / products/index.md).
    trialPolicy: "disabled",
    sellable: true,
    features: [
      { code: "agent.publish", name: "Publish agents", kind: "bool" },
      { code: "skill.register", name: "Register skills", kind: "bool" },
      { code: "task.publish", name: "Publish tasks", kind: "bool" },
      { code: "ai.strategy.run", name: "Run AI strategies", kind: "bool" },
      {
        code: "settlement.merkle_batch",
        name: "Merkle batch settlement",
        kind: "bool",
      },
      { code: "admin.ops.read", name: "Read platform operations", kind: "bool" },
      {
        code: "agent.limit",
        name: "Published agent limit",
        kind: "quota",
        quotaPeriod: "lifetime",
        meteringMode: "gauge",
      },
      {
        code: "task.publish.monthly",
        name: "Monthly task publications",
        kind: "quota",
        quotaPeriod: "calendar_month",
      },
      {
        code: "api.request.monthly",
        name: "Monthly API requests",
        kind: "quota",
        quotaPeriod: "calendar_month",
      },
      ...DOERFLOW_INTEGRATION_FEATURES,
    ],
    plans: [
      {
        code: "pro",
        name: "Pro",
        rank: 1,
        features: [
          { code: "agent.publish" },
          { code: "skill.register" },
          { code: "task.publish" },
          { code: "agent.limit", limitValue: DOERFLOW_PLAN_LIMITS.pro.agents },
          { code: "task.publish.monthly", limitValue: DOERFLOW_PLAN_LIMITS.pro.taskPublishMonthly },
          { code: "api.request.monthly", limitValue: DOERFLOW_PLAN_LIMITS.pro.apiRequestMonthly },
          ...doerflowIntegrationPlanFeatures("pro"),
        ],
      },
      {
        code: "ultra",
        name: "Ultra",
        rank: 2,
        features: [
          { code: "agent.publish" },
          { code: "skill.register" },
          { code: "task.publish" },
          { code: "agent.limit", limitValue: DOERFLOW_PLAN_LIMITS.ultra.agents },
          {
            code: "task.publish.monthly",
            limitValue: DOERFLOW_PLAN_LIMITS.ultra.taskPublishMonthly,
          },
          { code: "api.request.monthly", limitValue: DOERFLOW_PLAN_LIMITS.ultra.apiRequestMonthly },
          ...doerflowIntegrationPlanFeatures("ultra"),
        ],
      },
      {
        code: "enterprise",
        name: "Enterprise",
        rank: 3,
        features: [
          { code: "agent.publish" },
          { code: "skill.register" },
          { code: "task.publish" },
          { code: "ai.strategy.run" },
          { code: "settlement.merkle_batch" },
          { code: "admin.ops.read" },
          { code: "agent.limit", limitValue: DOERFLOW_PLAN_LIMITS.enterprise.agents },
          {
            code: "task.publish.monthly",
            limitValue: DOERFLOW_PLAN_LIMITS.enterprise.taskPublishMonthly,
          },
          {
            code: "api.request.monthly",
            limitValue: DOERFLOW_PLAN_LIMITS.enterprise.apiRequestMonthly,
          },
          ...doerflowIntegrationPlanFeatures("enterprise"),
        ],
      },
    ],
  },
  {
    code: "vistacast",
    name: "VistaCast",
    trialPolicy: "standard_7d",
    sellable: true,
    features: [
      { code: "visual.event", name: "Visual event ingest", kind: "bool" },
      { code: "preview.p2p", name: "On-demand P2P preview", kind: "bool" },
      {
        code: "camera.limit",
        name: "Camera limit",
        kind: "quota",
        quotaPeriod: "lifetime",
        meteringMode: "gauge",
      },
      {
        code: "site.limit",
        name: "Site limit",
        kind: "quota",
        quotaPeriod: "lifetime",
        meteringMode: "gauge",
      },
      {
        code: "preview.concurrent",
        name: "Concurrent preview sessions",
        kind: "quota",
        quotaPeriod: "concurrent",
        meteringMode: "gauge",
      },
      {
        code: "event.retention.days",
        name: "Event retention days",
        kind: "quota",
        quotaPeriod: "lifetime",
      },
      {
        code: "recording.storage.bytes",
        name: "Event clip and OTA media bytes",
        kind: "quota",
        quotaPeriod: "lifetime",
        meteringMode: "gauge",
      },
      { code: "cloud.bridge", name: "Cloud Bridge (point-metered)", kind: "bool" },
      { code: "cv.face", name: "Face CV (not commercially granted)", kind: "bool" },
      { code: "cv.staff", name: "Staff CV (not commercially granted)", kind: "bool" },
      { code: "cv.fall", name: "Fall CV (not commercially granted)", kind: "bool" },
      { code: "cv.smoke", name: "Smoke CV (not commercially granted)", kind: "bool" },
      {
        code: "cv.production",
        name: "Production computer vision (not commercially granted)",
        kind: "bool",
      },
    ],
    plans: [
      vistacastPlan("trial", "Trial", 1),
      vistacastPlan("pro", "Pro", 2),
      vistacastPlan("ultra", "Ultra", 3),
      vistacastPlan("enterprise", "Enterprise", 4),
    ],
  },
  {
    code: "syncrobrain",
    name: "SyncroBrain",
    trialPolicy: "standard_7d",
    sellable: true,
    features: [
      { code: "console", name: "Operator console", kind: "bool" },
      { code: "mqtt", name: "MQTT device ingest", kind: "bool" },
      { code: "ai.copilot", name: "AI Copilot (point-metered)", kind: "bool" },
      { code: "ai.autopilot", name: "AI Autopilot (point-metered)", kind: "bool" },
      {
        code: "device.limit",
        name: "Device limit",
        kind: "quota",
        quotaPeriod: "lifetime",
        meteringMode: "gauge",
      },
      {
        code: "telemetry.points.daily",
        name: "Daily telemetry points",
        kind: "quota",
        quotaPeriod: "calendar_day",
      },
      {
        code: "telemetry.retention.days",
        name: "Telemetry retention days",
        kind: "quota",
        quotaPeriod: "lifetime",
      },
      { code: "ha", name: "HA claims (not commercially granted)", kind: "bool" },
      {
        code: "doerflow.commerce",
        name: "DoerFlow commerce (not commercially granted)",
        kind: "bool",
      },
    ],
    plans: [
      syncrobrainPlan("trial", "Trial", 1),
      syncrobrainPlan("pro", "Pro", 2),
      syncrobrainPlan("ultra", "Ultra", 3),
      syncrobrainPlan("enterprise", "Enterprise", 4),
    ],
  },
];

export const SAMPLE_BUNDLE = {
  sku: "luminary_pro_bundle",
  name: "Luminary Pro Bundle",
  productCodes: ["dataluminary", "blockyedu", "vistaremote"] as const,
  planCode: "pro" as const,
};

export type OfferingSeed = {
  sku: string;
  productCode: string;
  planCode: "pro" | "ultra" | null;
  interval: "month" | "year" | "once";
  currency: "CNY" | "USD";
  market: "CN" | "GLOBAL";
  amountMinor: number;
  active: boolean;
  kind?: "subscription" | "course" | "ai_credit_pack" | "voice_pack";
  /** Product points. 1 point = 1 wallet credit (1_000_000 micro). Usage prices stay on the Rate Card. */
  resourceRef?: string | null;
};

/**
 * Shared AI point ladder (BlockyEdu spec §2.1).
 * Exactly **6 SKUs per currency** so the membership top-up grid is a clean 2×3
 * (desktop) / 3×2 (phone) — no orphan cells.
 * Drop ultra-cheap toe-dip ($4.99 / ¥10): entry starts at $10 / ¥50 so ARPU
 * anchors higher while still leaving a low-friction first buy.
 * Larger rungs embed the bonus in `credits` (pts / $ rises with pack size).
 * `resourceRef` = product points; fulfillment grants credits × 1_000_000 micro.
 */
export const AI_CREDIT_PACK_LADDER = [
  // CNY — ¥50 / ¥100 / ¥200 / ¥300 / ¥500 / ¥1000
  { suffix: "5200", currency: "CNY", market: "CN", amountMinor: 5000, credits: 5200 },
  { suffix: "10800", currency: "CNY", market: "CN", amountMinor: 10000, credits: 10800 },
  { suffix: "22000", currency: "CNY", market: "CN", amountMinor: 20000, credits: 22000 },
  { suffix: "33000", currency: "CNY", market: "CN", amountMinor: 30000, credits: 33000 },
  { suffix: "60000", currency: "CNY", market: "CN", amountMinor: 50000, credits: 60000 },
  { suffix: "125000", currency: "CNY", market: "CN", amountMinor: 100000, credits: 125000 },
  // USD — $10 / $30 / $50 / $100 / $200 / $500
  { suffix: "6500", currency: "USD", market: "GLOBAL", amountMinor: 1000, credits: 6500 },
  { suffix: "21000", currency: "USD", market: "GLOBAL", amountMinor: 3000, credits: 21000 },
  { suffix: "37500", currency: "USD", market: "GLOBAL", amountMinor: 5000, credits: 37500 },
  { suffix: "85000", currency: "USD", market: "GLOBAL", amountMinor: 10000, credits: 85000 },
  { suffix: "180000", currency: "USD", market: "GLOBAL", amountMinor: 20000, credits: 180000 },
  { suffix: "500000", currency: "USD", market: "GLOBAL", amountMinor: 50000, credits: 500000 },
] as const;

export type AiCreditPackSeed = {
  sku: string;
  productCode: string;
  currency: "CNY" | "USD";
  market: "CN" | "GLOBAL";
  amountMinor: number;
  credits: number;
};

/** Products whose published catalog includes the shared point ladder. */
export const AI_CREDIT_PACK_PRODUCT_CODES = [
  "blockyedu",
  "dataluminary",
  "vistaremote",
  "vistacast",
  "syncrobrain",
] as const;

export function aiCreditPacksFor(productCode: string): AiCreditPackSeed[] {
  return AI_CREDIT_PACK_LADDER.map((row) => ({
    sku: `${productCode}.credits.${row.suffix}`,
    productCode,
    currency: row.currency,
    market: row.market,
    amountMinor: row.amountMinor,
    credits: row.credits,
  }));
}

export function findAiCreditPack(sku: string): AiCreditPackSeed | undefined {
  const trimmed = sku.trim();
  if (!trimmed) return undefined;
  for (const productCode of AI_CREDIT_PACK_PRODUCT_CODES) {
    const hit = aiCreditPacksFor(productCode).find((row) => row.sku === trimmed);
    if (hit) return hit;
  }
  return undefined;
}

/** @deprecated Prefer `aiCreditPacksFor("blockyedu")`. Kept for existing imports. */
export const BLOCKYEDU_AI_CREDIT_PACKS = aiCreditPacksFor("blockyedu");

/** Conservative Hosted list prices in minor units (fen / cents). Not market research. */
export const CONSERVATIVE_OFFERING_PRICES = {
  CNY: {
    pro: { month: 9900, year: 99000 },
    ultra: { month: 19900, year: 199000 },
  },
  USD: {
    pro: { month: 1200, year: 12000 },
    ultra: { month: 2400, year: 24000 },
  },
} as const;

type OfferingPriceTable = {
  CNY: {
    pro: { month: number; year: number };
    ultra: { month: number; year: number };
  };
  USD: {
    pro: { month: number; year: number };
    ultra: { month: number; year: number };
  };
};

/**
 * Per-product list prices. Memberships are independent; DataLuminary and BlockyEdu
 * must not share the same default sticker price.
 */
export const PRODUCT_OFFERING_PRICES: Record<string, OfferingPriceTable> = {
  dataluminary: CONSERVATIVE_OFFERING_PRICES,
  blockyedu: {
    /** BlockyEdu spec/edu-membership-monetization-spec.md §2 (v0.3 / D12) */
    CNY: {
      pro: { month: 4900, year: 39900 },
      ultra: { month: 19900, year: 159900 },
    },
    USD: {
      pro: { month: 999, year: 7900 },
      ultra: { month: 2499, year: 19900 },
    },
  },
  vistaremote: {
    /** VistaRemote spec/membership-and-ai-points-spec.md §4 (SPEC-MEMB-001) */
    CNY: {
      pro: { month: 12900, year: 129000 },
      ultra: { month: 25900, year: 259000 },
    },
    USD: {
      pro: { month: 1299, year: 12900 },
      ultra: { month: 3499, year: 34900 },
    },
  },
  doerflow: CONSERVATIVE_OFFERING_PRICES,
  vistacast: {
    /** VistaCast spec/membership-and-ai-points-spec.md §4 (SPEC-MEMB-002) */
    CNY: {
      pro: { month: 10900, year: 109000 },
      ultra: { month: 44900, year: 449000 },
    },
    USD: {
      pro: { month: 1499, year: 14900 },
      ultra: { month: 5999, year: 59900 },
    },
  },
  syncrobrain: {
    /** SyncroBrain spec/membership-and-ai-points-spec.md §4 (SPEC-MEMB-003) */
    CNY: {
      pro: { month: 22900, year: 229000 },
      ultra: { month: 109900, year: 1099000 },
    },
    USD: {
      pro: { month: 2999, year: 29900 },
      ultra: { month: 14900, year: 149000 },
    },
  },
};

export function offeringPricesForProduct(productCode: string): OfferingPriceTable {
  return PRODUCT_OFFERING_PRICES[productCode] ?? CONSERVATIVE_OFFERING_PRICES;
}

export const SELLABLE_OFFERING_PRODUCT_CODES = [
  "dataluminary",
  "blockyedu",
  "vistaremote",
  "doerflow",
  "vistacast",
  "syncrobrain",
] as const;

export function buildSeedOfferings(
  productCodes: readonly string[] = SELLABLE_OFFERING_PRODUCT_CODES,
): OfferingSeed[] {
  const offerings: OfferingSeed[] = [];
  for (const productCode of productCodes) {
    const prices = offeringPricesForProduct(productCode);
    for (const planCode of ["pro", "ultra"] as const) {
      for (const interval of ["month", "year"] as const) {
        offerings.push(
          {
            sku: `${productCode}.${planCode}.${interval}.CNY`,
            productCode,
            planCode,
            interval,
            currency: "CNY",
            market: "CN",
            amountMinor: prices.CNY[planCode][interval],
            active: true,
          },
          {
            sku: `${productCode}.${planCode}.${interval}.USD`,
            productCode,
            planCode,
            interval,
            currency: "USD",
            market: "GLOBAL",
            amountMinor: prices.USD[planCode][interval],
            active: true,
          },
        );
      }
    }
    if ((AI_CREDIT_PACK_PRODUCT_CODES as readonly string[]).includes(productCode)) {
      for (const pack of aiCreditPacksFor(productCode)) {
        offerings.push({
          sku: pack.sku,
          productCode,
          planCode: null,
          interval: "once",
          currency: pack.currency,
          market: pack.market,
          amountMinor: pack.amountMinor,
          active: true,
          kind: "ai_credit_pack",
          resourceRef: String(pack.credits),
        });
      }
    }
  }
  return offerings;
}

export const SEED_OFFERINGS = buildSeedOfferings();
