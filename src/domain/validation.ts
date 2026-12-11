import type { QouraData } from "@/domain/models";

type RecordValue = Record<string, unknown>;

function isRecord(value: unknown): value is RecordValue {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isDateString(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function hasUniqueIds(values: unknown[]): boolean {
  const ids = values.map((value) => (isRecord(value) ? value.id : null));
  return ids.every(isNonEmptyString) && new Set(ids).size === ids.length;
}

function isValidMember(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.memberNumber) &&
    isNonEmptyString(value.name) &&
    isNonEmptyString(value.phone) &&
    isDateString(value.joinedAt) &&
    isDateString(value.updatedAt) &&
    (value.notes === undefined || typeof value.notes === "string") &&
    (value.archivedAt === undefined || isDateString(value.archivedAt)) &&
    (value.deletedAt === undefined || value.deletedAt === null || isDateString(value.deletedAt))
  );
}

function isValidPlan(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.name) &&
    ["monthly", "quarterly", "yearly", "custom"].includes(String(value.code)) &&
    Number.isInteger(value.durationDays) &&
    Number(value.durationDays) > 0 &&
    Number.isFinite(value.price) &&
    Number(value.price) >= 0 &&
    typeof value.isActive === "boolean" &&
    isDateString(value.updatedAt) &&
    (value.deletedAt === undefined || value.deletedAt === null || isDateString(value.deletedAt))
  );
}

function isValidSubscription(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.memberId) &&
    isNonEmptyString(value.planId) &&
    isDateString(value.startsAt) &&
    isDateString(value.endsAt) &&
    Number.isFinite(value.price) &&
    Number(value.price) >= 0 &&
    ["active", "expiring", "expired", "frozen"].includes(String(value.status)) &&
    isDateString(value.updatedAt) &&
    (value.deletedAt === undefined || value.deletedAt === null || isDateString(value.deletedAt))
  );
}

function isValidFreezePeriod(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.subscriptionId) &&
    isDateString(value.startsAt) &&
    isDateString(value.endsAt) &&
    Date.parse(value.endsAt) > Date.parse(value.startsAt) &&
    (value.reason === undefined || typeof value.reason === "string") &&
    isDateString(value.updatedAt) &&
    (value.deletedAt === undefined || value.deletedAt === null || isDateString(value.deletedAt))
  );
}

function isValidPayment(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.memberId) &&
    isNonEmptyString(value.subscriptionId) &&
    Number.isFinite(value.amount) &&
    Number(value.amount) >= 0 &&
    ["cash", "card", "transfer", "other"].includes(String(value.method)) &&
    isDateString(value.paidAt) &&
    isDateString(value.updatedAt) &&
    (value.note === undefined || typeof value.note === "string") &&
    (value.deletedAt === undefined || value.deletedAt === null || isDateString(value.deletedAt))
  );
}

function isValidExpense(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    isNonEmptyString(value.id) &&
    Number.isFinite(value.amount) &&
    Number(value.amount) >= 0 &&
    isNonEmptyString(value.category) &&
    isDateString(value.occurredAt) &&
    isDateString(value.updatedAt) &&
    (value.title === undefined || typeof value.title === "string") &&
    (value.note === undefined || typeof value.note === "string") &&
    (value.deletedAt === undefined || value.deletedAt === null || isDateString(value.deletedAt))
  );
}

function isValidAttendance(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.memberId) &&
    isDateString(value.checkedInAt) &&
    ["qr", "manual"].includes(String(value.source)) &&
    isDateString(value.updatedAt) &&
    (value.deletedAt === undefined || value.deletedAt === null || isDateString(value.deletedAt))
  );
}

function isValidNotification(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    isNonEmptyString(value.id) &&
    value.type === "membership_expiring" &&
    isNonEmptyString(value.memberId) &&
    isNonEmptyString(value.subscriptionId) &&
    isDateString(value.expiresAt) &&
    isDateString(value.createdAt) &&
    isDateString(value.updatedAt) &&
    ["new", "read"].includes(String(value.status)) &&
    (value.deletedAt === undefined || value.deletedAt === null || isDateString(value.deletedAt))
  );
}

export function isQouraData(value: unknown): value is QouraData {
  if (!isRecord(value) || !isRecord(value.gym) || !isRecord(value.settings)) {
    return false;
  }
  const {
    members,
    membershipPlans,
    subscriptions,
    freezePeriods,
    payments,
    expenses,
    attendance,
    notifications,
    gym,
    settings,
  } = value;
  if (
    value.schemaVersion !== 4 ||
    !isNonEmptyString(gym.id) ||
    !isNonEmptyString(gym.name) ||
    !isNonEmptyString(gym.currency) ||
    !isDateString(gym.createdAt) ||
    !isDateString(gym.updatedAt) ||
    (gym.deletedAt !== undefined && gym.deletedAt !== null && !isDateString(gym.deletedAt)) ||
    !Array.isArray(members) ||
    !Array.isArray(membershipPlans) ||
    !Array.isArray(subscriptions) ||
    !Array.isArray(freezePeriods) ||
    !Array.isArray(payments) ||
    !Array.isArray(expenses) ||
    !Array.isArray(attendance) ||
    !Array.isArray(notifications) ||
    !members.every(isValidMember) ||
    !membershipPlans.every(isValidPlan) ||
    !subscriptions.every(isValidSubscription) ||
    !freezePeriods.every(isValidFreezePeriod) ||
    !payments.every(isValidPayment) ||
    !expenses.every(isValidExpense) ||
    !attendance.every(isValidAttendance) ||
    !notifications.every(isValidNotification) ||
    !hasUniqueIds(members) ||
    !hasUniqueIds(membershipPlans) ||
    !hasUniqueIds(subscriptions) ||
    !hasUniqueIds(freezePeriods) ||
    !hasUniqueIds(payments) ||
    !hasUniqueIds(expenses) ||
    !hasUniqueIds(attendance) ||
    !hasUniqueIds(notifications)
  ) {
    return false;
  }

  const memberIds = new Set(members.map((member) => (member as RecordValue).id));
  const planIds = new Set(membershipPlans.map((plan) => (plan as RecordValue).id));
  const subscriptionById = new Map(
    subscriptions.map((subscription) => {
      const record = subscription as RecordValue;
      return [String(record.id), record];
    }),
  );
  if (
    !subscriptions.every((subscription) => {
      const record = subscription as RecordValue;
      return memberIds.has(record.memberId) && planIds.has(record.planId);
    }) ||
    !freezePeriods.every((period) =>
      subscriptionById.has(String((period as RecordValue).subscriptionId)),
    ) ||
    !payments.every((payment) => {
      const record = payment as RecordValue;
      const linkedSubscription = subscriptionById.get(String(record.subscriptionId));
      return (
        memberIds.has(record.memberId) &&
        linkedSubscription !== undefined &&
        linkedSubscription.memberId === record.memberId
      );
    }) ||
    !attendance.every((record) => memberIds.has((record as RecordValue).memberId)) ||
    !notifications.every((notification) => {
      const record = notification as RecordValue;
      const linkedSubscription = subscriptionById.get(String(record.subscriptionId));
      return (
        memberIds.has(record.memberId) &&
        linkedSubscription !== undefined &&
        linkedSubscription.memberId === record.memberId
      );
    })
  ) {
    return false;
  }

  const localeValid = settings.locale === "ar" || settings.locale === "en";
  const directionValid = settings.direction === "rtl" || settings.direction === "ltr";
  return (
    localeValid &&
    directionValid &&
    settings.numberingSystem === "latn" &&
    Number.isInteger(settings.reminderDaysBeforeExpiry) &&
    Number(settings.reminderDaysBeforeExpiry) >= 0 &&
    typeof settings.weeklyReminderEnabled === "boolean"
  );
}

export function assertQouraData(value: unknown): asserts value is QouraData {
  if (!isQouraData(value)) {
    throw new Error("The backup file is not a valid Qoura data set.");
  }
}
