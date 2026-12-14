import { summarizeSubscription } from "@/domain/calculations/subscriptions";
import type {
  InAppNotification,
  Member,
  QouraData,
  Subscription,
} from "@/domain/models";

export interface ExpiryReminderCandidate {
  id: string;
  member: Member;
  subscription: Subscription;
  expiresAt: string;
  expiryDate: string;
  reminderDate: string;
  daysRemaining: number;
}

function getCurrentSubscriptions(data: QouraData): Array<{
  member: Member;
  subscription: Subscription;
}> {
  const activeMembers = new Map(
    data.members
      .filter((member) => !member.archivedAt)
      .map((member) => [member.id, member]),
  );
  const latestByMember = new Map<
    string,
    { member: Member; subscription: Subscription }
  >();

  for (const subscription of data.subscriptions) {
    const member = activeMembers.get(subscription.memberId);
    if (!member) continue;

    const current = latestByMember.get(member.id);
    if (!current || Date.parse(subscription.endsAt) > Date.parse(current.subscription.endsAt)) {
      latestByMember.set(member.id, { member, subscription });
    }
  }

  return [...latestByMember.values()];
}

function subtractDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day - days)).toISOString().slice(0, 10);
}

export function getExpiryReminderCandidates(
  data: QouraData,
  now: Date,
): ExpiryReminderCandidate[] {
  if (!Number.isFinite(now.getTime())) {
    throw new Error("Current date is invalid.");
  }

  return getCurrentSubscriptions(data).flatMap(({ member, subscription }) => {
    if (subscription.status === "frozen") return [];

    const summary = summarizeSubscription(
      subscription,
      now,
      data.settings.reminderDaysBeforeExpiry,
    );
    if (summary.daysRemaining < 0) return [];

    const expiryDate = new Date(subscription.endsAt).toISOString().slice(0, 10);
    return [{
      id: `expiry-${member.id}-${expiryDate}`,
      member,
      subscription,
      expiresAt: subscription.endsAt,
      expiryDate,
      reminderDate: subtractDays(
        expiryDate,
        data.settings.reminderDaysBeforeExpiry,
      ),
      daysRemaining: summary.daysRemaining,
    }];
  });
}

export function createDueExpiryNotifications(
  data: QouraData,
  now: Date,
): InAppNotification[] {
  const existingIds = new Set(data.notifications.map((notification) => notification.id));
  const nowIso = now.toISOString();

  return getExpiryReminderCandidates(data, now)
    .filter(
      (candidate) =>
        candidate.daysRemaining <= data.settings.reminderDaysBeforeExpiry &&
        !existingIds.has(candidate.id),
    )
    .map((candidate) => ({
      id: candidate.id,
      type: "membership_expiring",
      memberId: candidate.member.id,
      subscriptionId: candidate.subscription.id,
      expiresAt: candidate.expiresAt,
      createdAt: nowIso,
      updatedAt: nowIso,
      deletedAt: null,
      status: "new",
    }));
}
