import type { MembershipStatus, Payment, Subscription } from "@/domain/models";
import { calculateRemainingAmount } from "@/domain/calculations/payments";

export interface SubscriptionSummary {
  status: MembershipStatus;
  daysRemaining: number;
}

export interface SubscriptionOverview extends SubscriptionSummary {
  remainingAmount: number;
  hasOutstandingBalance: boolean;
}

export function summarizeSubscription(
  subscription: Subscription,
  now: Date,
  expiringWithinDays = 3,
): SubscriptionSummary {
  const endTime = Date.parse(subscription.endsAt);
  if (!Number.isFinite(endTime)) {
    throw new Error(`Invalid subscription end date: ${subscription.id}`);
  }
  if (!Number.isFinite(now.getTime())) {
    throw new Error("Current date is invalid.");
  }
  if (!Number.isInteger(expiringWithinDays) || expiringWithinDays < 0) {
    throw new Error("Expiry warning days must be a non-negative integer.");
  }

  const endDay = Date.parse(`${new Date(endTime).toISOString().slice(0, 10)}T00:00:00.000Z`);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const daysRemaining = Math.round((endDay - today) / 86_400_000);
  if (subscription.status === "frozen") {
    return { status: "frozen", daysRemaining };
  }
  if (daysRemaining < 0) {
    return { status: "expired", daysRemaining };
  }
  if (daysRemaining <= expiringWithinDays) {
    return { status: "expiring", daysRemaining };
  }
  return { status: "active", daysRemaining };
}

export function summarizeSubscriptionWithBalance(
  subscription: Subscription,
  payments: readonly Payment[],
  now: Date,
  expiringWithinDays = 3,
): SubscriptionOverview {
  const membership = summarizeSubscription(subscription, now, expiringWithinDays);
  const remainingAmount = calculateRemainingAmount(subscription, payments);
  return {
    ...membership,
    remainingAmount,
    hasOutstandingBalance: remainingAmount > 0,
  };
}
