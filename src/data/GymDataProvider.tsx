import {
  AppState,
  ActivityIndicator,
  StyleSheet,
  View,
} from "react-native";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { PropsWithChildren } from "react";
import { createInitialData } from "@/data/seed/initialData";
import { createDueExpiryNotifications } from "@/domain/calculations/expiryNotifications";
import { migrateQouraData } from "@/data/schema/migrateQouraData";
import { createFileLocalDataStore, QOURA_DATA_STORE_KEY } from "@/data/storage/FileLocalDataStore";
import { assertQouraData } from "@/domain/validation";
import { reconcileExpiryReminders } from "@/notifications/expiryReminderScheduler";
import type { NotificationPermissionState } from "@/notifications/expiryReminderScheduler";
import { translateDashboardMessage } from "@/localization/dashboardMessages";
import type {
  AttendanceRecord,
  Expense,
  FreezePeriod,
  Gym,
  GymSettings,
  Member,
  MembershipPlan,
  Payment,
  QouraData,
  Subscription,
} from "@/domain/models";
import { useAuth } from "@/auth/AuthProvider";
import { useCloudSync, type SyncStatus } from "@/sync/useCloudSync";
import { DataLoadErrorScreen } from "@/components/DataLoadErrorScreen";
import { colors } from "@/theme/tokens";
import { LocaleProvider } from "@/localization/LocaleProvider";

interface GymDataContextValue {
  data: QouraData;
  isDataReady: boolean;
  storageError: string | null;
  notificationError: string | null;
  notificationPermission: NotificationPermissionState;
  replaceData: (data: QouraData) => void;
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  syncNow: () => Promise<void>;
  updateGym: (gym: Gym) => void;
  updateSettings: (settings: GymSettings) => void;
  addMembershipPlan: (plan: MembershipPlan) => void;
  updateMembershipPlan: (plan: MembershipPlan) => void;
  deleteMembershipPlan: (planId: string) => void;
  addMember: (member: Member, subscription: Subscription) => void;
  addSubscription: (subscription: Subscription) => void;
  updateMember: (member: Member) => void;
  archiveMember: (memberId: string, archivedAt: string) => void;
  updateSubscription: (subscription: Subscription) => void;
  deleteSubscription: (subscriptionId: string) => void;
  addPayment: (payment: Payment) => void;
  deletePayment: (paymentId: string) => void;
  addFreezePeriod: (period: FreezePeriod) => void;
  deleteFreezePeriod: (freezePeriodId: string) => void;
  addAttendance: (record: AttendanceRecord) => void;
  deleteAttendance: (attendanceId: string) => void;
  addExpense: (expense: Expense) => void;
  updateExpense: (expense: Expense) => void;
  deleteExpense: (expenseId: string) => void;
  markNotificationRead: (notificationId: string) => void;
  markAllNotificationsRead: () => void;
}

const GymDataContext = createContext<GymDataContextValue | null>(null);

export function GymDataProvider({ children }: PropsWithChildren) {
  const { account } = useAuth();
  // Keyed on the file name: auth refreshes must not reload the data from disk.
  const fileName =
    !account || account.usesOriginalFile ? "qoura-data" : `qoura-data-${account.id}`;
  const store = useMemo(() => createFileLocalDataStore(fileName), [fileName]);
  const [data, setData] = useState(() => createInitialData());
  const [isDataReady, setIsDataReady] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [dataLoadError, setDataLoadError] = useState<string | null>(null);
  const [notificationError, setNotificationError] = useState<string | null>(null);
  const [notificationPermission, setNotificationPermission] =
    useState<NotificationPermissionState>("unknown");
  const [notificationNow, setNotificationNow] = useState(() => new Date());
  const [persistenceAllowed, setPersistenceAllowed] = useState(false);
  const writeQueue = useRef<Promise<void>>(Promise.resolve());
  const notificationSyncQueue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    let active = true;
    async function loadLocalData() {
      try {
        const stored = await store.read<unknown>(QOURA_DATA_STORE_KEY);
        if (stored !== null) {
          const migrated = migrateQouraData(stored);
          assertQouraData(migrated);
          if (active) {
            setData(migrated);
          }
        }
        if (active) {
          setPersistenceAllowed(true);
        }
      } catch (error) {
        if (active) {
          const message = error instanceof Error ? error.message : "Local data could not be loaded.";
          setStorageError(message);
          setDataLoadError(message);
        }
      } finally {
        if (active) {
          setIsDataReady(true);
        }
      }
    }

    void loadLocalData();
    return () => {
      active = false;
    };
  }, [store]);

  const restoreBackup = useCallback(async () => {
    try {
      const parsed = await store.readBackup();
      if (parsed === null) {
        setDataLoadError("No backup file found.");
        return;
      }
      const migrated = migrateQouraData(parsed);
      assertQouraData(migrated);
      setData(migrated);
      // Write the restored data as the new current data
      await store.write(QOURA_DATA_STORE_KEY, migrated);
      // Without this, nothing edited after the restore would be saved.
      setPersistenceAllowed(true);
      setDataLoadError(null);
      setStorageError(null);
    } catch (error) {
      setDataLoadError(error instanceof Error ? error.message : "Failed to restore backup.");
    }
  }, [store]);

  const retryLoad = useCallback(async () => {
    setDataLoadError(null);
    setStorageError(null);
    try {
      const stored = await store.read<unknown>(QOURA_DATA_STORE_KEY);
      if (stored !== null) {
        const migrated = migrateQouraData(stored);
        assertQouraData(migrated);
        setData(migrated);
      }
      setPersistenceAllowed(true);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Local data could not be loaded.";
      setStorageError(message);
      setDataLoadError(message);
    }
  }, [store]);

  const applySync = useCallback(
    async (change: (current: QouraData) => QouraData) => {
      let failure: unknown;
      const next = await new Promise<QouraData>((resolve) => {
        setData((current) => {
          try {
            const changed = change(current);
            resolve(changed);
            return changed;
          } catch (error) {
            failure = error;
            resolve(current);
            return current;
          }
        });
      });
      if (failure) throw failure;
      // Save before the sync position moves forward.
      const write = writeQueue.current
        .catch(() => undefined)
        .then(() => store.write(QOURA_DATA_STORE_KEY, next));
      writeQueue.current = write;
      await write;
      return next;
    },
    [store],
  );

  const { syncStatus, lastSyncedAt, syncNow, reset: resetSync } = useCloudSync({
    ownerId: account?.id ?? null,
    enabled: isDataReady && persistenceAllowed,
    data,
    apply: applySync,
  });

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const scheduleMidnightRefresh = () => {
      const now = new Date();
      const nextMidnight = new Date(now);
      nextMidnight.setHours(24, 0, 0, 0);
      timer = setTimeout(() => {
        setNotificationNow(new Date());
        scheduleMidnightRefresh();
      }, Math.max(1_000, nextMidnight.getTime() - now.getTime() + 250));
    };
    const appStateListener = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        setNotificationNow(new Date());
      }
    });

    scheduleMidnightRefresh();
    return () => {
      clearTimeout(timer);
      appStateListener.remove();
    };
  }, []);

  useEffect(() => {
    if (!isDataReady || !persistenceAllowed) {
      return;
    }
    const write = writeQueue.current
      .catch(() => undefined)
      .then(() => store.write(QOURA_DATA_STORE_KEY, data));
    writeQueue.current = write;
    void write
      .then(() => setStorageError(null))
      .catch((error: unknown) => {
        setStorageError(
          error instanceof Error ? error.message : "Local data could not be saved.",
        );
      });
  }, [data, isDataReady, persistenceAllowed, store]);

  const replaceData = useCallback((replacement: QouraData) => {
    assertQouraData(replacement);
    setData(replacement);
    setPersistenceAllowed(true);
    setStorageError(null);
    // A restored backup is compared with the cloud again; newer cloud edits win.
    void resetSync();
  }, [resetSync]);
  const updateGym = useCallback((gym: Gym) => {
    setData((current) => ({ ...current, gym: { ...gym, updatedAt: new Date().toISOString() } }));
  }, []);
  const updateSettings = useCallback((settings: GymSettings) => {
    setData((current) => ({ ...current, settings }));
  }, []);
  const addMembershipPlan = useCallback((plan: MembershipPlan) => {
    setData((current) => ({
      ...current,
      membershipPlans: [...current.membershipPlans, plan],
    }));
  }, []);
  const updateMembershipPlan = useCallback((updated: MembershipPlan) => {
    setData((current) => ({
      ...current,
      membershipPlans: current.membershipPlans.map((plan) =>
        plan.id === updated.id ? { ...updated, updatedAt: new Date().toISOString() } : plan,
      ),
    }));
  }, []);
  const addMember = useCallback((member: Member, subscription: Subscription) => {
    setData((current) => ({
      ...current,
      members: [...current.members, member],
      subscriptions: [...current.subscriptions, subscription],
    }));
  }, []);
  const addSubscription = useCallback((subscription: Subscription) => {
    setData((current) => ({
      ...current,
      subscriptions: [...current.subscriptions, subscription],
    }));
  }, []);
  const updateMember = useCallback((updated: Member) => {
    setData((current) => ({
      ...current,
      members: current.members.map((member) =>
        member.id === updated.id ? { ...updated, updatedAt: new Date().toISOString() } : member,
      ),
    }));
  }, []);
  const archiveMember = useCallback((memberId: string, archivedAt: string) => {
    const timestamp = new Date().toISOString();
    setData((current) => ({
      ...current,
      members: current.members.map((member) =>
        member.id === memberId ? { ...member, archivedAt, updatedAt: timestamp, deletedAt: timestamp } : member,
      ),
      notifications: current.notifications.filter(
        (notification) => notification.memberId !== memberId,
      ),
    }));
  }, []);
  const updateSubscription = useCallback((updated: Subscription) => {
    setData((current) => ({
      ...current,
      subscriptions: current.subscriptions.map((subscription) =>
        subscription.id === updated.id ? { ...updated, updatedAt: new Date().toISOString() } : subscription,
      ),
    }));
  }, []);
  const addPayment = useCallback((payment: Payment) => {
    setData((current) => ({
      ...current,
      payments: [...current.payments, payment],
    }));
  }, []);
  const addFreezePeriod = useCallback((period: FreezePeriod) => {
    setData((current) => ({
      ...current,
      freezePeriods: [...current.freezePeriods, period],
    }));
  }, []);
  const addAttendance = useCallback((record: AttendanceRecord) => {
    setData((current) => ({
      ...current,
      attendance: [...current.attendance, record],
    }));
  }, []);
  const addExpense = useCallback((expense: Expense) => {
    setData((current) => ({
      ...current,
      expenses: [...current.expenses, expense],
    }));
  }, []);
  const updateExpense = useCallback((updated: Expense) => {
    setData((current) => ({
      ...current,
      expenses: current.expenses.map((expense) =>
        expense.id === updated.id ? { ...updated, updatedAt: new Date().toISOString() } : expense,
      ),
    }));
  }, []);
  const deleteExpense = useCallback((expenseId: string) => {
    const timestamp = new Date().toISOString();
    setData((current) => ({
      ...current,
      expenses: current.expenses.map((expense) =>
        expense.id === expenseId ? { ...expense, deletedAt: timestamp, updatedAt: timestamp } : expense,
      ),
    }));
  }, []);
  const deleteMembershipPlan = useCallback((planId: string) => {
    const timestamp = new Date().toISOString();
    setData((current) => ({
      ...current,
      membershipPlans: current.membershipPlans.map((plan) =>
        plan.id === planId ? { ...plan, deletedAt: timestamp, updatedAt: timestamp } : plan,
      ),
    }));
  }, []);
  const deleteSubscription = useCallback((subscriptionId: string) => {
    const timestamp = new Date().toISOString();
    setData((current) => ({
      ...current,
      subscriptions: current.subscriptions.map((subscription) =>
        subscription.id === subscriptionId ? { ...subscription, deletedAt: timestamp, updatedAt: timestamp } : subscription,
      ),
    }));
  }, []);
  const deletePayment = useCallback((paymentId: string) => {
    const timestamp = new Date().toISOString();
    setData((current) => ({
      ...current,
      payments: current.payments.map((payment) =>
        payment.id === paymentId ? { ...payment, deletedAt: timestamp, updatedAt: timestamp } : payment,
      ),
    }));
  }, []);
  const deleteFreezePeriod = useCallback((freezePeriodId: string) => {
    const timestamp = new Date().toISOString();
    setData((current) => ({
      ...current,
      freezePeriods: current.freezePeriods.map((period) =>
        period.id === freezePeriodId ? { ...period, deletedAt: timestamp, updatedAt: timestamp } : period,
      ),
    }));
  }, []);
  const deleteAttendance = useCallback((attendanceId: string) => {
    const timestamp = new Date().toISOString();
    setData((current) => ({
      ...current,
      attendance: current.attendance.map((record) =>
        record.id === attendanceId ? { ...record, deletedAt: timestamp, updatedAt: timestamp } : record,
      ),
    }));
  }, []);
  const markNotificationRead = useCallback((notificationId: string) => {
    setData((current) => {
      const notification = current.notifications.find(
        (candidate) => candidate.id === notificationId,
      );
      if (!notification || notification.status === "read") return current;
      return {
        ...current,
        notifications: current.notifications.map((candidate) =>
          candidate.id === notificationId
            ? { ...candidate, status: "read" }
            : candidate,
        ),
      };
    });
  }, []);
  const markAllNotificationsRead = useCallback(() => {
    setData((current) => {
      if (!current.notifications.some((notification) => notification.status === "new")) {
        return current;
      }
      return {
        ...current,
        notifications: current.notifications.map((notification) => ({
          ...notification,
          status: "read",
        })),
      };
    });
  }, []);

  useEffect(() => {
    if (!isDataReady || !persistenceAllowed) return;

    const dueNotifications = createDueExpiryNotifications(data, notificationNow);
    if (dueNotifications.length > 0) {
      setData((current) => {
        const existingIds = new Set(
          current.notifications.map((notification) => notification.id),
        );
        const additions = dueNotifications.filter(
          (notification) => !existingIds.has(notification.id),
        );
        return additions.length > 0
          ? {
              ...current,
              notifications: [...current.notifications, ...additions],
            }
          : current;
      });
    }

    const sync = async () => {
      const locale = data.settings.locale;
      const permission = await reconcileExpiryReminders(
        data,
        notificationNow,
        locale,
        (key, values) => translateDashboardMessage(locale, key, values),
      );
      setNotificationPermission(permission);
      setNotificationError(null);
    };
    const task = notificationSyncQueue.current.then(sync, sync);
    notificationSyncQueue.current = task.then(
      () => undefined,
      () => undefined,
    );
    void task.catch((error: unknown) => {
      setNotificationError(
        error instanceof Error
          ? error.message
          : "Local expiry notifications could not be synchronized.",
      );
    });
  }, [data, isDataReady, notificationNow, persistenceAllowed]);

  const value = useMemo(
    () => ({
      data,
      isDataReady,
      storageError,
      notificationError,
      notificationPermission,
      replaceData,
      syncStatus,
      lastSyncedAt,
      syncNow,
      updateGym,
      updateSettings,
      addMembershipPlan,
      updateMembershipPlan,
      deleteMembershipPlan,
      addMember,
      addSubscription,
      updateMember,
      archiveMember,
      updateSubscription,
      deleteSubscription,
      addPayment,
      deletePayment,
      addFreezePeriod,
      deleteFreezePeriod,
      addAttendance,
      deleteAttendance,
      addExpense,
      updateExpense,
      deleteExpense,
      markNotificationRead,
      markAllNotificationsRead,
    }),
    [
      addAttendance,
      addMembershipPlan,
      addFreezePeriod,
      addMember,
      addPayment,
      addSubscription,
      addExpense,
      archiveMember,
      data,
      deleteAttendance,
      deleteExpense,
      deleteFreezePeriod,
      deleteMembershipPlan,
      deletePayment,
      deleteSubscription,
      isDataReady,
      markAllNotificationsRead,
      markNotificationRead,
      notificationError,
      notificationPermission,
      replaceData,
      storageError,
      syncStatus,
      lastSyncedAt,
      syncNow,
      updateGym,
      updateMember,
      updateMembershipPlan,
      updateExpense,
      updateSettings,
      updateSubscription,
    ],
  );

  return (
    <GymDataContext.Provider value={value}>
      {dataLoadError ? (
        <LocaleProvider>
          <DataLoadErrorScreen
            message={dataLoadError}
            onRetry={retryLoad}
            onRestoreBackup={restoreBackup}
          />
        </LocaleProvider>
      ) : isDataReady ? (
        children
      ) : (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.primary} />
        </View>
      )}
    </GymDataContext.Provider>
  );
}

export function useGymData(): GymDataContextValue {
  const context = useContext(GymDataContext);
  if (!context) {
    throw new Error("useGymData must be used within GymDataProvider.");
  }
  return context;
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.background,
  },
});
