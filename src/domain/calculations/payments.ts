import type { Payment, Subscription } from "@/domain/models";

export function calculateRemainingAmount(
  subscription: Subscription,
  payments: readonly Payment[],
): number {
  if (!Number.isFinite(subscription.price) || subscription.price < 0) {
    throw new Error(`Invalid subscription price: ${subscription.id}`);
  }

  const paidAmount = payments
    .filter((payment) => payment.subscriptionId === subscription.id)
    .reduce((total, payment) => {
      if (!Number.isFinite(payment.amount) || payment.amount < 0) {
        throw new Error(`Invalid payment amount: ${payment.id}`);
      }
      return total + payment.amount;
    }, 0);

  return Math.round(Math.max(0, subscription.price - paidAmount) * 100) / 100;
}
