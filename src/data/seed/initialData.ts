import type { Gym, GymSettings, QouraData } from "@/domain/models";

const schemaVersion = 4;

export function createInitialData(now: Date = new Date()): QouraData {
  if (!Number.isFinite(now.getTime())) {
    throw new Error("Initial data date is invalid.");
  }
  const timestamp = now.toISOString();
  const gym: Gym = {
    id: "gym-qoura",
    name: "Qoura",
    currency: "EGP",
    createdAt: timestamp,
    updatedAt: timestamp,
    deletedAt: null,
  };
  const settings: GymSettings = {
    locale: "ar",
    direction: "rtl",
    numberingSystem: "latn",
    reminderDaysBeforeExpiry: 3,
    weeklyReminderEnabled: false,
  };
  return createEmptyData(gym, settings, now);
}

export function createEmptyData(
  gym: Gym,
  settings: GymSettings,
  now: Date = new Date(),
): QouraData {
  if (!Number.isFinite(now.getTime())) {
    throw new Error("Empty data date is invalid.");
  }
  return {
    schemaVersion,
    gym: {
      ...gym,
      createdAt: gym.createdAt ?? now.toISOString(),
      updatedAt: now.toISOString(),
      deletedAt: null,
    },
    members: [],
    membershipPlans: [],
    subscriptions: [],
    freezePeriods: [],
    payments: [],
    expenses: [],
    attendance: [],
    notifications: [],
    settings: { ...settings },
  };
}
