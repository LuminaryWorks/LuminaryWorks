import { randomUUID } from "node:crypto";
import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import type { AccountConfig } from "../config/account.config";
import {
  AccountCouponEntity,
  AccountImportRunEntity,
  AccountInviteEntity,
  AccountMessageEntity,
  AccountMessageReplyEntity,
  AccountProfileEntity,
  AccountSocialEntity,
} from "../database/entities";
import { DEFAULT_NOTIFICATIONS, inviteCodeFor } from "./defaults";

export interface ProfilePatch {
  name?: string;
  email?: string;
  phone?: string;
  bio?: string;
  gender?: string;
  birthday?: string | null;
  location?: string;
  website?: string;
  avatarUrl?: string | null;
}

export interface ImportPayload {
  source: string;
  profiles?: Array<Record<string, unknown>>;
  messages?: Array<Record<string, unknown>>;
  replies?: Array<Record<string, unknown>>;
  social?: Array<Record<string, unknown>>;
  invites?: Array<Record<string, unknown>>;
  coupons?: Array<Record<string, unknown>>;
  /** source user id → IdP subject. Missing keys keep the source user id. */
  subjectMap?: Record<string, string>;
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function subjectOf(sourceUserId: string, map?: Record<string, string>): string {
  const mapped = map?.[sourceUserId]?.trim();
  return mapped || sourceUserId;
}

@Injectable()
export class AccountService {
  constructor(
    @InjectRepository(AccountProfileEntity)
    private readonly profiles: Repository<AccountProfileEntity>,
    @InjectRepository(AccountMessageEntity)
    private readonly messages: Repository<AccountMessageEntity>,
    @InjectRepository(AccountMessageReplyEntity)
    private readonly replies: Repository<AccountMessageReplyEntity>,
    @InjectRepository(AccountSocialEntity)
    private readonly social: Repository<AccountSocialEntity>,
    @InjectRepository(AccountInviteEntity)
    private readonly invites: Repository<AccountInviteEntity>,
    @InjectRepository(AccountCouponEntity)
    private readonly coupons: Repository<AccountCouponEntity>,
    @InjectRepository(AccountImportRunEntity)
    private readonly imports: Repository<AccountImportRunEntity>,
    private readonly config: ConfigService,
  ) {}

  private inviteBase(): string {
    return this.config.getOrThrow<AccountConfig>("account").inviteBaseUrl;
  }

  async getOrCreateProfile(subjectId: string, seed?: { name?: string; email?: string }) {
    const existing = await this.profiles.findOne({ where: { subjectId } });
    if (existing) return existing;
    return this.profiles.save(
      this.profiles.create({
        subjectId,
        name: seed?.name?.trim() || "",
        email: seed?.email?.trim() || "",
        inviteCode: inviteCodeFor(subjectId),
        joinDate: new Date().toISOString().slice(0, 10),
        notificationSettings: { ...DEFAULT_NOTIFICATIONS },
      }),
    );
  }

  mapProfile(row: AccountProfileEntity) {
    return {
      id: row.subjectId,
      name: row.name,
      email: row.email,
      phone: row.phone,
      bio: row.bio,
      avatarUrl: row.avatarUrl,
      gender: row.gender,
      birthday: row.birthday,
      location: row.location,
      website: row.website,
      joinDate: row.joinDate,
      inviteCode: row.inviteCode,
    };
  }

  async getProfile(subjectId: string) {
    return this.mapProfile(await this.getOrCreateProfile(subjectId));
  }

  async updateProfile(subjectId: string, patch: ProfilePatch) {
    const row = await this.getOrCreateProfile(subjectId);
    if (patch.name != null) row.name = patch.name.trim();
    if (patch.email != null) row.email = patch.email.trim();
    if (patch.phone != null) row.phone = patch.phone.trim();
    if (patch.bio != null) row.bio = patch.bio.trim();
    if (patch.gender != null) row.gender = patch.gender;
    if (patch.birthday !== undefined) row.birthday = patch.birthday;
    if (patch.location != null) row.location = patch.location.trim();
    if (patch.website != null) row.website = patch.website.trim();
    if (patch.avatarUrl !== undefined) row.avatarUrl = patch.avatarUrl;
    return this.mapProfile(await this.profiles.save(row));
  }

  async listMessages(subjectId: string) {
    const items = await this.messages.find({
      where: { subjectId },
      order: { createdAt: "DESC" },
    });
    return {
      items: items.map((m) => ({
        id: m.id,
        type: m.type,
        title: m.title,
        content: m.content,
        read: m.read,
        avatar: m.avatar,
        time: m.time,
      })),
      unread: items.filter((m) => !m.read).length,
    };
  }

  async readMessage(subjectId: string, id: string) {
    const row = await this.messages.findOne({ where: { id, subjectId } });
    if (!row) throw new NotFoundException("消息不存在");
    row.read = true;
    return this.messages.save(row);
  }

  async readAllMessages(subjectId: string) {
    await this.messages.update({ subjectId, read: false }, { read: true });
    return { ok: true };
  }

  async listReplies(subjectId: string, messageId: string) {
    const msg = await this.messages.findOne({ where: { id: messageId, subjectId } });
    if (!msg) throw new NotFoundException("消息不存在");
    const items = await this.replies.find({
      where: { messageId },
      order: { createdAt: "ASC" },
    });
    return {
      items: items.map((r) => ({
        id: r.id,
        senderId: r.isMine ? subjectId : `peer-${messageId}`,
        senderName: r.senderName,
        content: r.content,
        time: r.createdAt.toISOString().slice(0, 16).replace("T", " "),
        isMine: r.isMine,
      })),
    };
  }

  async addReply(
    subjectId: string,
    messageId: string,
    body: { content?: string; senderName?: string },
  ) {
    const msg = await this.messages.findOne({ where: { id: messageId, subjectId } });
    if (!msg) throw new NotFoundException("消息不存在");
    const content = (body.content || "").trim();
    if (!content) throw new BadRequestException("内容不能为空");
    const profile = await this.getOrCreateProfile(subjectId);
    const row = await this.replies.save(
      this.replies.create({
        id: randomUUID(),
        messageId,
        subjectId,
        senderName: body.senderName?.trim() || profile.name || "我",
        content,
        isMine: true,
      }),
    );
    return {
      id: row.id,
      senderId: subjectId,
      senderName: row.senderName,
      content: row.content,
      time: row.createdAt.toISOString().slice(0, 16).replace("T", " "),
      isMine: true,
    };
  }

  async listSocial(subjectId: string, type?: string) {
    const where =
      type === "follow" || type === "block" ? { subjectId, type } : { subjectId };
    const items = await this.social.find({ where, order: { createdAt: "DESC" } });
    return {
      items: items.map((s) => ({
        id: s.id,
        type: s.type,
        targetId: s.targetId,
        name: s.targetName,
        title: s.targetTitle,
        courseCount: s.courseCount,
        studentCount: s.studentCount,
        reason: s.reason,
        blockedAt: s.blockedAt || undefined,
        isFollowed: s.type === "follow",
        teacherId: s.targetId,
        avatar: "",
      })),
    };
  }

  async addSocial(
    subjectId: string,
    dto: { type?: string; targetId?: string; targetName?: string; targetTitle?: string; reason?: string },
  ) {
    if (dto.type !== "follow" && dto.type !== "block") {
      throw new BadRequestException("type 无效");
    }
    const targetName = dto.targetName?.trim();
    if (!targetName) throw new BadRequestException("名称不能为空");
    return this.social.save(
      this.social.create({
        id: randomUUID(),
        subjectId,
        type: dto.type,
        targetId: dto.targetId?.trim() || `t-${Date.now()}`,
        targetName,
        targetTitle: dto.targetTitle?.trim() ?? "",
        reason: dto.reason ?? null,
        blockedAt: dto.type === "block" ? new Date().toISOString().slice(0, 10) : "",
      }),
    );
  }

  async removeSocial(subjectId: string, id: string) {
    await this.social.delete({ id, subjectId });
    return { ok: true };
  }

  async getInvite(subjectId: string) {
    const profile = await this.getOrCreateProfile(subjectId);
    const records = await this.invites.find({
      where: { subjectId },
      order: { joinDate: "DESC" },
    });
    const settled = records.filter((r) => r.status === "settled");
    const pending = records.filter((r) => r.status === "pending");
    return {
      stats: {
        totalInvited: records.length,
        totalReward: settled.reduce((sum, r) => sum + r.reward, 0),
        pendingReward: pending.reduce((sum, r) => sum + r.reward, 0),
        inviteCode: profile.inviteCode,
        inviteLink: `${this.inviteBase()}/join?ref=${profile.inviteCode}`,
      },
      records: records.map((r) => ({
        id: r.id,
        name: r.name,
        joinDate: r.joinDate,
        reward: r.reward,
        status: r.status,
      })),
    };
  }

  async getNotifications(subjectId: string) {
    const profile = await this.getOrCreateProfile(subjectId);
    return { ...(profile.notificationSettings ?? DEFAULT_NOTIFICATIONS) };
  }

  async updateNotifications(subjectId: string, settings: Record<string, boolean> | undefined) {
    if (!settings || typeof settings !== "object") {
      throw new BadRequestException("settings 无效");
    }
    const profile = await this.getOrCreateProfile(subjectId);
    profile.notificationSettings = {
      ...(profile.notificationSettings ?? DEFAULT_NOTIFICATIONS),
      ...settings,
    };
    await this.profiles.save(profile);
    return profile.notificationSettings;
  }

  async listCoupons(subjectId: string) {
    const items = await this.coupons.find({
      where: { subjectId },
      order: { createdAt: "DESC" },
    });
    return {
      items: items.map((c) => ({
        id: c.id,
        title: c.title,
        amount: c.amount,
        status: c.status,
        expireAt: c.expireAt,
        note: c.note,
      })),
    };
  }

  async importRows(payload: ImportPayload) {
    if (!payload?.source?.trim()) throw new BadRequestException("source 无效");
    const map = payload.subjectMap;
    let profiles = 0;
    for (const row of payload.profiles ?? []) {
      const sourceUser = text(row.userId) || text(row.subjectId);
      if (!sourceUser) continue;
      const subjectId = subjectOf(sourceUser, map);
      const existing = await this.profiles.findOne({ where: { subjectId } });
      const next = existing ?? this.profiles.create({ subjectId });
      next.name = text(row.name, next.name);
      next.email = text(row.email, next.email);
      next.phone = text(row.phone, next.phone);
      next.bio = text(row.bio, next.bio);
      next.avatarUrl = row.avatarUrl == null ? next.avatarUrl : text(row.avatarUrl) || null;
      next.gender = text(row.gender, next.gender || "secret");
      next.birthday = row.birthday == null ? next.birthday : text(row.birthday) || null;
      next.location = text(row.location, next.location);
      next.website = text(row.website, next.website);
      next.joinDate = text(row.joinDate, next.joinDate);
      next.inviteCode = text(row.inviteCode, next.inviteCode || inviteCodeFor(subjectId));
      if (row.notificationSettings && typeof row.notificationSettings === "object") {
        next.notificationSettings = row.notificationSettings as Record<string, boolean>;
      }
      await this.profiles.save(next);
      profiles += 1;
    }

    const messages = await this.upsertById(payload.messages ?? [], map, async (row, subjectId, id) => {
      const existing = await this.messages.findOne({ where: { id } });
      const next = existing ?? this.messages.create({ id });
      next.subjectId = subjectId;
      next.type = text(row.type, "system");
      next.title = text(row.title, "消息");
      next.content = text(row.content);
      next.read = Boolean(row.read);
      next.avatar = row.avatar == null ? null : text(row.avatar) || null;
      next.time = text(row.time);
      await this.messages.save(next);
    });

    const replies = await this.upsertById(payload.replies ?? [], map, async (row, subjectId, id) => {
      const existing = await this.replies.findOne({ where: { id } });
      const next = existing ?? this.replies.create({ id });
      next.subjectId = subjectId;
      next.messageId = text(row.messageId);
      next.senderName = text(row.senderName);
      next.content = text(row.content);
      next.isMine = Boolean(row.isMine);
      await this.replies.save(next);
    });

    const social = await this.upsertById(payload.social ?? [], map, async (row, subjectId, id) => {
      const existing = await this.social.findOne({ where: { id } });
      const next = existing ?? this.social.create({ id });
      next.subjectId = subjectId;
      next.type = text(row.type, "follow");
      next.targetId = text(row.targetId);
      next.targetName = text(row.targetName, "用户");
      next.targetTitle = text(row.targetTitle);
      next.courseCount = num(row.courseCount);
      next.studentCount = num(row.studentCount);
      next.reason = row.reason == null ? null : text(row.reason);
      next.blockedAt = text(row.blockedAt);
      await this.social.save(next);
    });

    const invites = await this.upsertById(payload.invites ?? [], map, async (row, subjectId, id) => {
      const existing = await this.invites.findOne({ where: { id } });
      const next = existing ?? this.invites.create({ id });
      next.subjectId = subjectId;
      next.name = text(row.name, "用户");
      next.joinDate = text(row.joinDate);
      next.reward = num(row.reward);
      next.status = text(row.status, "pending");
      await this.invites.save(next);
    });

    const coupons = await this.upsertById(payload.coupons ?? [], map, async (row, subjectId, id) => {
      const existing = await this.coupons.findOne({ where: { id } });
      const next = existing ?? this.coupons.create({ id });
      next.subjectId = subjectId;
      next.title = text(row.title);
      next.amount = num(row.amount);
      next.status = text(row.status, "available");
      next.expireAt = text(row.expireAt);
      next.note = text(row.note);
      await this.coupons.save(next);
    });

    const counts = { profiles, messages, replies, social, invites, coupons };
    await this.imports.save(this.imports.create({ source: payload.source.trim(), counts }));
    return { ok: true, counts };
  }

  private async upsertById(
    rows: Array<Record<string, unknown>>,
    map: Record<string, string> | undefined,
    write: (row: Record<string, unknown>, subjectId: string, id: string) => Promise<void>,
  ): Promise<number> {
    let count = 0;
    for (const row of rows) {
      const id = text(row.id);
      const sourceUser = text(row.userId) || text(row.subjectId);
      if (!id || !sourceUser) continue;
      await write(row, subjectOf(sourceUser, map), id);
      count += 1;
    }
    return count;
  }
}
