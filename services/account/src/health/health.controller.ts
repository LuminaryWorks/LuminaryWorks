import { Controller, Get } from "@nestjs/common";
import { HealthCheck, HealthCheckService, TypeOrmHealthIndicator } from "@nestjs/terminus";

export const ACCOUNT_SERVICE_NAME = "luminary-account";
export const ACCOUNT_SERVICE_VERSION = "0.1.0";

@Controller()
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly db: TypeOrmHealthIndicator,
  ) {}

  @Get("health")
  liveness() {
    return { status: "ok" };
  }

  @Get("ready")
  @HealthCheck()
  readiness() {
    return this.health.check([() => this.db.pingCheck("database")]);
  }

  @Get("version")
  version() {
    const gitSha = process.env.ACCOUNT_GIT_SHA?.trim();
    return {
      service: ACCOUNT_SERVICE_NAME,
      version: ACCOUNT_SERVICE_VERSION,
      gitSha: gitSha ? gitSha : "unknown",
    };
  }
}
