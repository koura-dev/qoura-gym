export function migrateQouraData(value: unknown): unknown {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return value;
  }

  const data = value as Record<string, unknown>;
  if (data.schemaVersion !== 3 && data.schemaVersion !== 2) {
    return value;
  }

  const now = new Date().toISOString();

  // Migration from v2 to v3 (notifications)
  if (data.schemaVersion === 2) {
    const v3 = {
      ...data,
      schemaVersion: 3,
      notifications: Array.isArray(data.notifications) ? data.notifications : [],
    };
    // Continue to v4 migration
    return migrateQouraData(v3);
  }

  // Migration from v3 to v4 (sync fields: updatedAt, deletedAt)
  if (data.schemaVersion === 3) {
    const gym = data.gym as Record<string, unknown> | undefined;
    const members = Array.isArray(data.members) ? data.members : [];
    const plans = Array.isArray(data.membershipPlans) ? data.membershipPlans : [];
    const subscriptions = Array.isArray(data.subscriptions) ? data.subscriptions : [];
    const freezes = Array.isArray(data.freezePeriods) ? data.freezePeriods : [];
    const payments = Array.isArray(data.payments) ? data.payments : [];
    const expenses = Array.isArray(data.expenses) ? data.expenses : [];
    const attendance = Array.isArray(data.attendance) ? data.attendance : [];
    const notifications = Array.isArray(data.notifications) ? data.notifications : [];

    return {
      ...data,
      schemaVersion: 4,
      gym: gym
        ? {
            ...gym,
            updatedAt: (gym.updatedAt as string) || (gym.createdAt as string) || now,
            deletedAt: null,
          }
        : undefined,
      members: members.map((member: Record<string, unknown>) => ({
        ...member,
        updatedAt: member.updatedAt ?? member.joinedAt ?? now,
        deletedAt: null,
      })),
      membershipPlans: plans.map((plan: Record<string, unknown>) => ({
        ...plan,
        updatedAt: plan.updatedAt ?? now,
        deletedAt: null,
      })),
      subscriptions: subscriptions.map((sub: Record<string, unknown>) => ({
        ...sub,
        updatedAt: sub.updatedAt ?? sub.startsAt ?? now,
        deletedAt: null,
      })),
      freezePeriods: freezes.map((freeze: Record<string, unknown>) => ({
        ...freeze,
        updatedAt: freeze.updatedAt ?? freeze.startsAt ?? now,
        deletedAt: null,
      })),
      payments: payments.map((payment: Record<string, unknown>) => ({
        ...payment,
        updatedAt: payment.updatedAt ?? payment.paidAt ?? now,
        deletedAt: null,
      })),
      expenses: expenses.map((expense: Record<string, unknown>) => ({
        ...expense,
        updatedAt: expense.updatedAt ?? expense.occurredAt ?? now,
        deletedAt: null,
      })),
      attendance: attendance.map((record: Record<string, unknown>) => ({
        ...record,
        updatedAt: record.updatedAt ?? record.checkedInAt ?? now,
        deletedAt: null,
      })),
      notifications: notifications.map((notification: Record<string, unknown>) => ({
        ...notification,
        updatedAt: notification.updatedAt ?? notification.createdAt ?? now,
        deletedAt: null,
      })),
    };
  }

  return value;
}
