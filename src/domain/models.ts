export type MembershipStatus = "active" | "expiring" | "expired" | "frozen";
export type SubscriptionPlan = "monthly" | "quarterly" | "yearly" | "custom";
export type PaymentMethod = "cash" | "card" | "transfer" | "other";

export interface Gym {
  id: string;
  name: string;
  currency: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface Member {
  id: string;
  memberNumber: string;
  name: string;
  phone: string;
  joinedAt: string;
  notes?: string;
  archivedAt?: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface MembershipPlan {
  id: string;
  code: SubscriptionPlan;
  name: string;
  durationDays: number;
  price: number;
  isActive: boolean;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface Subscription {
  id: string;
  memberId: string;
  planId: string;
  startsAt: string;
  endsAt: string;
  price: number;
  status: MembershipStatus;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface FreezePeriod {
  id: string;
  subscriptionId: string;
  startsAt: string;
  endsAt: string;
  reason?: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface Payment {
  id: string;
  memberId: string;
  subscriptionId: string;
  amount: number;
  method: PaymentMethod;
  paidAt: string;
  note?: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface Expense {
  id: string;
  amount: number;
  category: string;
  occurredAt: string;
  title?: string;
  note?: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface AttendanceRecord {
  id: string;
  memberId: string;
  checkedInAt: string;
  source: "qr" | "manual";
  updatedAt: string;
  deletedAt?: string | null;
}

export interface InAppNotification {
  id: string;
  type: "membership_expiring";
  memberId: string;
  subscriptionId: string;
  expiresAt: string;
  createdAt: string;
  status: "new" | "read";
  updatedAt: string;
  deletedAt?: string | null;
}

export interface GymSettings {
  locale: "ar" | "en";
  direction: "rtl" | "ltr";
  numberingSystem: "latn";
  reminderDaysBeforeExpiry: number;
  weeklyReminderEnabled: boolean;
}

export interface QouraData {
  schemaVersion: number;
  gym: Gym;
  members: Member[];
  membershipPlans: MembershipPlan[];
  subscriptions: Subscription[];
  freezePeriods: FreezePeriod[];
  payments: Payment[];
  expenses: Expense[];
  attendance: AttendanceRecord[];
  notifications: InAppNotification[];
  settings: GymSettings;
}
