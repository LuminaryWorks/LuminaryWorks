export interface AccountConfig {
  port: number;
  databaseUrl: string;
  serviceKey: string;
  migrationsRun: boolean;
  nodeEnv: string;
  inviteBaseUrl: string;
}

function flag(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === "") return fallback;
  return value === "1" || value === "true" || value === "TRUE";
}

function integer(value: string | undefined, fallback: number): number {
  if (value === undefined || value === "") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function loadAccountConfig(
  env: Record<string, string | undefined> = process.env,
): AccountConfig {
  return {
    port: integer(env.ACCOUNT_PORT, 3070),
    databaseUrl:
      env.ACCOUNT_DATABASE_URL?.trim() || "postgres://account:CHANGE_ME@127.0.0.1:5433/account",
    serviceKey: env.ACCOUNT_SERVICE_KEY?.trim() ?? "",
    migrationsRun: flag(env.ACCOUNT_MIGRATIONS_RUN, true),
    nodeEnv: env.NODE_ENV?.trim() || "development",
    inviteBaseUrl: (env.ACCOUNT_INVITE_BASE_URL?.trim() || "https://blockyedu.com").replace(/\/$/, ""),
  };
}

export default function accountConfig() {
  return { account: loadAccountConfig() };
}
