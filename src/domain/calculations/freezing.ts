import type { FreezePeriod, Subscription } from "@/domain/models";
import { summarizeSubscription } from "@/domain/calculations/subscriptions";

export function validateFreezePeriod(period: FreezePeriod): void {
  const startsAt = Date.parse(period.startsAt);
  const endsAt = Date.parse(period.endsAt);

  if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt)) {
    throw new Error(`Invalid freeze period dates: ${period.id}`);
  }
  if (endsAt <= startsAt) {
    throw new Error(`Freeze period must end after it starts: ${period.id}`);
  }
}

export interface FreezeSubscriptionResult {
  subscription: Subscription;
  freezePeriod: FreezePeriod;
}

export function freezeSubscription(
  subscription: Subscription,
  period: FreezePeriod,
  existingPeriods: readonly FreezePeriod[] = [],
): FreezeSubscriptionResult {
  validateFreezePeriod(period);
  if (period.subscriptionId !== subscription.id) {
    throw new Error("Freeze period belongs to a different subscription.");
  }
  if (subscription.status === "frozen") {
    throw new Error(`Subscription is already frozen: ${subscription.id}`);
  }

  const start = Date.parse(period.startsAt);
  const end = Date.parse(period.endsAt);
  const overlaps = existingPeriods.some((existing) => {
    validateFreezePeriod(existing);
    if (existing.subscriptionId !== subscription.id) {
      return false;
    }
    return start < Date.parse(existing.endsAt) && end > Date.parse(existing.startsAt);
  });
  if (overlaps) {
    throw new Error("Freeze period overlaps an existing period.");
  }

  const subscriptionEnd = Date.parse(subscription.endsAt);
  if (!Number.isFinite(subscriptionEnd)) {
    throw new Error(`Invalid subscription end date: ${subscription.id}`);
  }

  // Freeze intervals are [startsAt, endsAt); their elapsed duration extends the subscription.
  return {
    subscription: {
      ...subscription,
      endsAt: new Date(subscriptionEnd + (end - start)).toISOString(),
      status: "frozen",
    },
    freezePeriod: period,
  };
}

export function unfreezeSubscription(
  subscription: Subscription,
  now: Date,
  expiringWithinDays = 3,
): Subscription {
  const resumedSubscription = { ...subscription, status: "active" as const };
  return {
    ...resumedSubscription,
    status: summarizeSubscription(resumedSubscription, now, expiringWithinDays).status,
  };
}
