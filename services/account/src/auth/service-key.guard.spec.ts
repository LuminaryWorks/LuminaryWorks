import { UnauthorizedException } from "@nestjs/common";
import { ServiceKeyGuard } from "./service-key.guard";

function contextOf(headers: Record<string, string>, url = "/v1/account/profile") {
  const request: Record<string, unknown> = { headers, url };
  return {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
    request,
  };
}

describe("ServiceKeyGuard", () => {
  const guard = new ServiceKeyGuard({
    getOrThrow: () => ({ serviceKey: "dev-account-service-key-change-me" }),
  } as never);

  it("rejects a missing service key", () => {
    const ctx = contextOf({ "x-act-as-subject": "sub-1" });
    expect(() => guard.canActivate(ctx as never)).toThrow(UnauthorizedException);
  });

  it("rejects a user call without a subject", () => {
    const ctx = contextOf({ "x-service-key": "dev-account-service-key-change-me" });
    expect(() => guard.canActivate(ctx as never)).toThrow(UnauthorizedException);
  });

  it("stores the subject on a valid call", () => {
    const ctx = contextOf({
      "x-service-key": "dev-account-service-key-change-me",
      "x-act-as-subject": "sub-1",
    });
    expect(guard.canActivate(ctx as never)).toBe(true);
    expect(ctx.request.accountSubject).toBe("sub-1");
  });

  it("allows internal import without a subject", () => {
    const ctx = contextOf(
      { "x-service-key": "dev-account-service-key-change-me" },
      "/internal/account/import",
    );
    expect(guard.canActivate(ctx as never)).toBe(true);
  });
});
