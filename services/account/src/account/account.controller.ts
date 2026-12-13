import { Body, Controller, Delete, Get, Param, Post, Put, Query, Req, UseGuards } from "@nestjs/common";
import { ACCOUNT_SUBJECT_KEY, ServiceKeyGuard } from "../auth/service-key.guard";
import { AccountService, type ProfilePatch } from "./account.service";

type AccountRequest = { [ACCOUNT_SUBJECT_KEY]?: string };

@Controller("v1/account")
@UseGuards(ServiceKeyGuard)
export class AccountController {
  constructor(private readonly account: AccountService) {}

  private subject(req: AccountRequest): string {
    return req[ACCOUNT_SUBJECT_KEY] ?? "";
  }

  @Get("profile")
  profile(@Req() req: AccountRequest) {
    return this.account.getProfile(this.subject(req));
  }

  @Put("profile")
  updateProfile(@Req() req: AccountRequest, @Body() body: ProfilePatch) {
    return this.account.updateProfile(this.subject(req), body ?? {});
  }

  @Get("messages")
  messages(@Req() req: AccountRequest) {
    return this.account.listMessages(this.subject(req));
  }

  @Post("messages/read-all")
  readAll(@Req() req: AccountRequest) {
    return this.account.readAllMessages(this.subject(req));
  }

  @Post("messages/:id/read")
  readOne(@Req() req: AccountRequest, @Param("id") id: string) {
    return this.account.readMessage(this.subject(req), id);
  }

  @Get("messages/:id/replies")
  replies(@Req() req: AccountRequest, @Param("id") id: string) {
    return this.account.listReplies(this.subject(req), id);
  }

  @Post("messages/:id/replies")
  addReply(
    @Req() req: AccountRequest,
    @Param("id") id: string,
    @Body() body: { content?: string; senderName?: string },
  ) {
    return this.account.addReply(this.subject(req), id, body ?? {});
  }

  @Get("social")
  social(@Req() req: AccountRequest, @Query("type") type?: string) {
    return this.account.listSocial(this.subject(req), type);
  }

  @Post("social")
  addSocial(@Req() req: AccountRequest, @Body() body: Record<string, string>) {
    return this.account.addSocial(this.subject(req), body ?? {});
  }

  @Delete("social/:id")
  removeSocial(@Req() req: AccountRequest, @Param("id") id: string) {
    return this.account.removeSocial(this.subject(req), id);
  }

  @Get("invite")
  invite(@Req() req: AccountRequest) {
    return this.account.getInvite(this.subject(req));
  }

  @Get("notifications")
  notifications(@Req() req: AccountRequest) {
    return this.account.getNotifications(this.subject(req));
  }

  @Put("notifications")
  updateNotifications(@Req() req: AccountRequest, @Body() body: { settings?: Record<string, boolean> }) {
    return this.account.updateNotifications(this.subject(req), body?.settings);
  }

  @Get("coupons")
  coupons(@Req() req: AccountRequest) {
    return this.account.listCoupons(this.subject(req));
  }
}
