import { Body, Controller, Post, UseGuards } from "@nestjs/common";
import { ServiceKeyGuard } from "../auth/service-key.guard";
import { AccountService, type ImportPayload } from "./account.service";

@Controller("internal/account")
@UseGuards(ServiceKeyGuard)
export class ImportController {
  constructor(private readonly account: AccountService) {}

  @Post("import")
  importRows(@Body() body: ImportPayload) {
    return this.account.importRows(body);
  }
}
