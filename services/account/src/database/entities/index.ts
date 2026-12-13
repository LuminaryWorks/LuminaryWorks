import { AccountCouponEntity } from "./account-coupon.entity";
import { AccountImportRunEntity } from "./account-import-run.entity";
import { AccountInviteEntity } from "./account-invite.entity";
import { AccountMessageReplyEntity } from "./account-message-reply.entity";
import { AccountMessageEntity } from "./account-message.entity";
import { AccountProfileEntity } from "./account-profile.entity";
import { AccountSocialEntity } from "./account-social.entity";

export const ALL_ENTITIES = [
  AccountProfileEntity,
  AccountMessageEntity,
  AccountMessageReplyEntity,
  AccountSocialEntity,
  AccountInviteEntity,
  AccountCouponEntity,
  AccountImportRunEntity,
];

export {
  AccountCouponEntity,
  AccountImportRunEntity,
  AccountInviteEntity,
  AccountMessageEntity,
  AccountMessageReplyEntity,
  AccountProfileEntity,
  AccountSocialEntity,
};
