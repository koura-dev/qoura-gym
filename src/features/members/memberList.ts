import { calculateRemainingAmount } from "@/domain/calculations/payments";
import { summarizeSubscription } from "@/domain/calculations/subscriptions";
import type {
  Member,
  MembershipPlan,
  MembershipStatus,
  QouraData,
  Subscription,
} from "@/domain/models";
import type { DashboardMessageKey, Locale } from "@/localization/dashboardMessages";
import { formatNumber, toLatinDigits } from "@/localization/formatNumbers";
import { colors } from "@/theme/tokens";
import type { MemberFilter, MemberSort } from "@/features/members/types";

export interface MemberListItem {
  member: Member;
  subscription: Subscription | null;
  plan: MembershipPlan | null;
  status: MembershipStatus | null;
  daysRemaining: number | null;
  remainingAmount: number;
  hasOutstandingBalance: boolean;
}

export type Translate = (
  key: DashboardMessageKey,
  values?: Record<string, string | number>,
) => string;

export function buildMemberListItems(data: QouraData, now: Date): MemberListItem[] {
  const latestByMember = new Map<string, Subscription>();
  const subscriptionsByMember = new Map<string, Subscription[]>();
  for (const subscription of data.subscriptions) {
    if (subscription.deletedAt) continue;
    const memberSubscriptions = subscriptionsByMember.get(subscription.memberId) ?? [];
    memberSubscriptions.push(subscription);
    subscriptionsByMember.set(subscription.memberId, memberSubscriptions);

    const current = latestByMember.get(subscription.memberId);
    if (!current || Date.parse(subscription.endsAt) > Date.parse(current.endsAt)) {
      latestByMember.set(subscription.memberId, subscription);
    }
  }
  const planById = new Map(
    data.membershipPlans.filter((plan) => !plan.deletedAt).map((plan) => [plan.id, plan]),
  );

  return data.members
    .filter((member) => !member.archivedAt && !member.deletedAt)
    .map((member) => {
      const subscription = latestByMember.get(member.id) ?? null;
      const memberSubscriptions = subscriptionsByMember.get(member.id) ?? [];
      if (!subscription) {
        return {
          member,
          subscription: null,
          plan: null,
          status: null,
          daysRemaining: null,
          remainingAmount: 0,
          hasOutstandingBalance: false,
        };
      }

      const summary = summarizeSubscription(
        subscription,
        now,
        data.settings.reminderDaysBeforeExpiry,
      );
      const remainingAmount = memberSubscriptions.reduce(
        (total, entry) => total + calculateRemainingAmount(entry, data.payments.filter((p) => !p.deletedAt)),
        0,
      );
      return {
        member,
        subscription,
        plan: planById.get(subscription.planId) ?? null,
        status: summary.status,
        daysRemaining: summary.daysRemaining,
        remainingAmount,
        hasOutstandingBalance: remainingAmount > 0,
      };
    });
}

export function countMembersByFilter(items: readonly MemberListItem[]): Record<MemberFilter, number> {
  return {
    all: items.length,
    active: items.filter((item) => item.status === "active").length,
    expiring: items.filter((item) => item.status === "expiring").length,
    expired: items.filter((item) => item.status === "expired").length,
    frozen: items.filter((item) => item.status === "frozen").length,
    balanceDue: items.filter((item) => item.hasOutstandingBalance).length,
  };
}

export function filterAndSortMembers(
  items: readonly MemberListItem[],
  search: string,
  filter: MemberFilter,
  sort: MemberSort,
  locale: Locale,
  t: Translate,
): MemberListItem[] {
  const query = toLatinDigits(search.trim()).toLocaleLowerCase(locale);
  const queryDigits = query.replace(/[^\d]/g, "");
  const result = items.filter((item) => {
    const matchesFilter =
      filter === "all" ||
      (filter === "balanceDue"
        ? item.hasOutstandingBalance
        : item.status === filter);
    if (!matchesFilter) {
      return false;
    }
    if (!query) {
      return true;
    }

    const text = [item.member.name, item.member.phone, item.member.memberNumber]
      .join(" ")
      .toLocaleLowerCase(locale);
    const digits = toLatinDigits(
      `${item.member.phone} ${item.member.memberNumber}`,
    ).replace(/[^\d]/g, "");
    return text.includes(query) || (queryDigits.length > 0 && digits.includes(queryDigits));
  });

  const planLabel = (item: MemberListItem) => getPlanLabel(item.plan?.code, t);
  return result.sort((left, right) => {
    switch (sort) {
      case "name":
        return left.member.name.localeCompare(right.member.name, locale);
      case "expiration":
        return (
          (left.daysRemaining ?? Number.MAX_SAFE_INTEGER) -
          (right.daysRemaining ?? Number.MAX_SAFE_INTEGER)
        );
      case "plan":
        return planLabel(left).localeCompare(planLabel(right), locale);
      case "newest":
        return Date.parse(right.member.joinedAt) - Date.parse(left.member.joinedAt);
    }
  });
}

export function getPlanLabel(code: MembershipPlan["code"] | undefined, t: Translate): string {
  switch (code) {
    case "monthly":
      return t("planMonthly");
    case "quarterly":
      return t("planQuarterly");
    case "yearly":
      return t("planYearly");
    case "custom":
      return t("planCustom");
    default:
      return t("statusNoSubscription");
  }
}

export function getMemberStatusColor(status: MembershipStatus | null): string {
  switch (status) {
    case "active":
      return colors.active;
    case "expiring":
      return colors.expiring;
    case "expired":
      return colors.expired;
    case "frozen":
      return colors.textMuted;
    default:
      return colors.accentCool;
  }
}

export function getMemberStatusLabel(status: MembershipStatus | null, t: Translate): string {
  switch (status) {
    case "active":
      return t("statusActive");
    case "expiring":
      return t("statusExpiring");
    case "expired":
      return t("statusExpired");
    case "frozen":
      return t("statusFrozen");
    default:
      return t("statusNoSubscription");
  }
}

export function getMemberDetail(item: MemberListItem, t: Translate): string {
  if (!item.subscription || item.daysRemaining === null || item.status === null) {
    return t("statusNoSubscription");
  }
  if (item.status === "frozen") {
    return t("statusFrozen");
  }
  if (item.status === "expired") {
    return t("expiredDays", { count: formatNumber(Math.abs(item.daysRemaining)) });
  }
  if (item.daysRemaining === 0) {
    return t("expiresToday");
  }
  return t("remainingDays", { count: formatNumber(item.daysRemaining) });
}
