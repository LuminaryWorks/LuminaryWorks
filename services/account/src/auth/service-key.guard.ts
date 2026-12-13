import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { AccountConfig } from "../config/account.config";
import { safeEqualString } from "./safe-equal";

export const ACCOUNT_SUBJECT_KEY = "accountSubject";

function header(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string | undefined {
  const found = Object.entries(headers).find(([key]) => key.toLowerCase() === name.toLowerCase());
  const value = found?.[1];
  const raw = Array.isArray(value) ? value[0] : value;
  return raw?.trim() || undefined;
}

@Injectable()
export class ServiceKeyGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{
      headers: Record<string, string | string[] | undefined>;
      [ACCOUNT_SUBJECT_KEY]?: string;
      url?: string;
    }>();
    const expected = this.config.getOrThrow<AccountConfig>("account").serviceKey;
    const provided = header(request.headers, "x-service-key");
    if (!expected || !provided || !safeEqualString(provided, expected)) {
      throw new UnauthorizedException();
    }
    const path = request.url ?? "";
    if (path.startsWith("/internal/")) return true;
    const subject = header(request.headers, "x-act-as-subject");
    if (!subject) throw new UnauthorizedException();
    request[ACCOUNT_SUBJECT_KEY] = subject;
    return true;
  }
}
