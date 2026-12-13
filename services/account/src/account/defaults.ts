export const DEFAULT_NOTIFICATIONS: Record<string, boolean> = {
  courseUpdate: true,
  orderStatus: true,
  promotions: false,
  systemNotice: true,
  replyNotice: true,
  smsEnabled: true,
  emailEnabled: true,
  appPush: true,
};

export function inviteCodeFor(subjectId: string): string {
  const compact = subjectId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 6).toUpperCase();
  return `INV${compact || "USER"}`;
}
