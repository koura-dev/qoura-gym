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
import {
  fileLocalDataStore,
  QOURA_DATA_STORE_KEY,
  readBackupRaw,
  setCurrentUser,
} from "@/data/storage/FileLocalDataStore";
import { assertQouraData } from "@/domain/validation";
import { reconcileExpiryReminders } from "@/notifications/expiryReminderScheduler";
import type { NotificationPermissionState } from "@/notifications/expiryReminderScheduler";
import { DEFAULT_LOCALE, translateDashboardMessage } from "@/localization/dashboardMessages";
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
import { initSyncTriggers, notifyLocalWrite } from "@/sync/syncTriggers";
import { DataLoadErrorScreen } from "@/components/DataLoadErrorScreen";
import { colors } from "@/theme/tokens";
import { getSession, subscribeToAuthChanges } from "@/sync/auth";

interface GymDataContextValue {
  data: QouraData;
  isDataReady: boolean;
  storageError: string | null;
  notificationError: string | null;
  notificationPermission: NotificationPermissionState;
  replaceData: (data: QouraData) => void;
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
  const [data, setData] = useState(() => createInitialData());
  const [isDataReady, setIsDataReady] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [dataLoadError, setDataLoadError] = useState<string | null>(null);
  const [notificationError, setNotificationError] = useState<string | null>(null);
  const [notificationPermission, setNotificationPermission] =
    useState<NotificationPermissionState>("unknown");
  const [notificationNow, setNotificationNow] = useState(() => new Date());
  const [persistenceAllowed, setPersistenceAllowed] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [loadedUserId, setLoadedUserId] = useState<string | null | undefined>(undefined);
  const [authResolved, setAuthResolved] = useState(false);
  const dataRef = useRef(data);
  dataRef.current = data;
  const writeQueue = useRef<Promise<void>>(Promise.resolve());
  const notificationSyncQueue = useRef<Promise<void>>(Promise.resolve());

  // Resolve initial session and subscribe to auth changes so data reloads per account
  useEffect(() => {
    let active = true;

    async function resolveInitialUser() {
      try {
        const session = await getSession();
        if (!active) return;
        const userId = session?.userId ?? null;
        setCurrentUser(userId);
        setCurrentUserId(userId);
      } finally {
        if (active) {
          setAuthResolved(true);
        }
      }
    }

    void resolveInitialUser();

    const unsubscribe = subscribeToAuthChanges((session) => {
      if (!active) return;
      const userId = session?.userId ?? null;
      setCurrentUser(userId);
      setCurrentUserId(userId);
      setAuthResolved(true);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Load local data when auth is resolved or account changes
  useEffect(() => {
    if (!authResolved) return;

    let active = true;
    setCurrentUser(currentUserId);
    setIsDataReady(false);
    setPersistenceAllowed(false);
    setLoadedUserId(undefined);
    setDataLoadError(null);
    setStorageError(null);
    setData(createInitialData());

    async function loadLocalData() {
      try {
        const stored = await fileLocalDataStore.read<unknown>(QOURA_DATA_STORE_KEY);
        if (stored !== null) {
          const migrated = migrateQouraData(stored);
          assertQouraData(migrated);
          if (active) {
            setData(migrated);
          }
        }
        if (active) {
          setLoadedUserId(currentUserId);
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
  }, [authResolved, currentUserId]);

  const restoreBackup = useCallback(async () => {
    try {
      setCurrentUser(currentUserId);
      const parsed = await readBackupRaw(currentUserId);
      if (parsed === null) {
        setDataLoadError("No backup file found.");
        return;
      }
      const migrated = migrateQouraData(parsed);
      assertQouraData(migrated);
      setData(migrated);
      // Write the restored data as the new current data
      await fileLocalDataStore.write(QOURA_DATA_STORE_KEY, migrated);
      setLoadedUserId(currentUserId);
      setPersistenceAllowed(true);
      setDataLoadError(null);
      setStorageError(null);
    } catch (error) {
      setDataLoadError(error instanceof Error ? error.message : "Failed to restore backup.");
    }
  }, [currentUserId]);

  const retryLoad = useCallback(async () => {
    setDataLoadError(null);
    setStorageError(null);
    try {
      setCurrentUser(currentUserId);
      const stored = await fileLocalDataStore.read<unknown>(QOURA_DATA_STORE_KEY);
      if (stored !== null) {
        const migrated = migrateQouraData(stored);
        assertQouraData(migrated);
        setData(migrated);
      }
      setLoadedUserId(currentUserId);
      setPersistenceAllowed(true);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Local data could not be loaded.";
      setStorageError(message);
      setDataLoadError(message);
    }
  }, [currentUserId]);

  // Initialize sync triggers when data is ready for the current user
  useEffect(() => {
    if (!authResolved || !isDataReady || !persistenceAllowed || loadedUserId !== currentUserId) return;
    const cleanup = initSyncTriggers(
      () => dataRef.current,
      (newData) => setData(newData),
    );
    return cleanup;
  }, [authResolved, currentUserId, isDataReady, loadedUserId, persistenceAllowed]);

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
    if (!authResolved || !isDataReady || !persistenceAllowed || loadedUserId !== currentUserId) {
      return;
    }
    const targetUserId = loadedUserId;
    const write = writeQueue.current
      .catch(() => undefined)
      .then(() => {
        setCurrentUser(targetUserId);
        return fileLocalDataStore.write(QOURA_DATA_STORE_KEY, data);
      });
    writeQueue.current = write;
    void write
      .then(() => setStorageError(null))
      .catch((error: unknown) => {
        setStorageError(
          error instanceof Error ? error.message : "Local data could not be saved.",
        );
      });
  }, [authResolved, currentUserId, data, isDataReady, loadedUserId, persistenceAllowed]);

  const replaceData = useCallback((replacement: QouraData) => {
    assertQouraData(replacement);
    setData(replacement);
    setPersistenceAllowed(true);
    setStorageError(null);
    notifyLocalWrite();
  }, []);
  const updateGym = useCallback((gym: Gym) => {
    setData((current) => ({ ...current, gym: { ...gym, updatedAt: new Date().toISOString() } }));
    notifyLocalWrite();
  }, []);
  const updateSettings = useCallback((settings: GymSettings) => {
    setData((current) => ({ ...current, settings }));
    notifyLocalWrite();
  }, []);
  const addMembershipPlan = useCallback((plan: MembershipPlan) => {
    setData((current) => ({
      ...current,
      membershipPlans: [...current.membershipPlans, plan],
    }));
    notifyLocalWrite();
  }, []);
  const updateMembershipPlan = useCallback((updated: MembershipPlan) => {
    setData((current) => ({
      ...current,
      membershipPlans: current.membershipPlans.map((plan) =>
        plan.id === updated.id ? { ...updated, updatedAt: new Date().toISOString() } : plan,
      ),
    }));
    notifyLocalWrite();
  }, []);
  const addMember = useCallback((member: Member, subscription: Subscription) => {
    setData((current) => ({
      ...current,
      members: [...current.members, member],
      subscriptions: [...current.subscriptions, subscription],
    }));
    notifyLocalWrite();
  }, []);
  const addSubscription = useCallback((subscription: Subscription) => {
    setData((current) => ({
      ...current,
      subscriptions: [...current.subscriptions, subscription],
    }));
    notifyLocalWrite();
  }, []);
  const updateMember = useCallback((updated: Member) => {
    setData((current) => ({
      ...current,
      members: current.members.map((member) =>
        member.id === updated.id ? { ...updated, updatedAt: new Date().toISOString() } : member,
      ),
    }));
    notifyLocalWrite();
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
    notifyLocalWrite();
  }, []);
  const updateSubscription = useCallback((updated: Subscription) => {
    setData((current) => ({
      ...current,
      subscriptions: current.subscriptions.map((subscription) =>
        subscription.id === updated.id ? { ...updated, updatedAt: new Date().toISOString() } : subscription,
      ),
    }));
    notifyLocalWrite();
  }, []);
  const addPayment = useCallback((payment: Payment) => {
    setData((current) => ({
      ...current,
      payments: [...current.payments, payment],
    }));
    notifyLocalWrite();
  }, []);
  const addFreezePeriod = useCallback((period: FreezePeriod) => {
    setData((current) => ({
      ...current,
      freezePeriods: [...current.freezePeriods, period],
    }));
    notifyLocalWrite();
  }, []);
  const addAttendance = useCallback((record: AttendanceRecord) => {
    setData((current) => ({
      ...current,
      attendance: [...current.attendance, record],
    }));
    notifyLocalWrite();
  }, []);
  const addExpense = useCallback((expense: Expense) => {
    setData((current) => ({
      ...current,
      expenses: [...current.expenses, expense],
    }));
    notifyLocalWrite();
  }, []);
  const updateExpense = useCallback((updated: Expense) => {
    setData((current) => ({
      ...current,
      expenses: current.expenses.map((expense) =>
        expense.id === updated.id ? { ...updated, updatedAt: new Date().toISOString() } : expense,
      ),
    }));
    notifyLocalWrite();
  }, []);
  const deleteExpense = useCallback((expenseId: string) => {
    const timestamp = new Date().toISOString();
    setData((current) => ({
      ...current,
      expenses: current.expenses.map((expense) =>
        expense.id === expenseId ? { ...expense, deletedAt: timestamp, updatedAt: timestamp } : expense,
      ),
    }));
    notifyLocalWrite();
  }, []);
  const deleteMembershipPlan = useCallback((planId: string) => {
    const timestamp = new Date().toISOString();
    setData((current) => ({
      ...current,
      membershipPlans: current.membershipPlans.map((plan) =>
        plan.id === planId ? { ...plan, deletedAt: timestamp, updatedAt: timestamp } : plan,
      ),
    }));
    notifyLocalWrite();
  }, []);
  const deleteSubscription = useCallback((subscriptionId: string) => {
    const timestamp = new Date().toISOString();
    setData((current) => ({
      ...current,
      subscriptions: current.subscriptions.map((subscription) =>
        subscription.id === subscriptionId ? { ...subscription, deletedAt: timestamp, updatedAt: timestamp } : subscription,
      ),
    }));
    notifyLocalWrite();
  }, []);
  const deletePayment = useCallback((paymentId: string) => {
    const timestamp = new Date().toISOString();
    setData((current) => ({
      ...current,
      payments: current.payments.map((payment) =>
        payment.id === paymentId ? { ...payment, deletedAt: timestamp, updatedAt: timestamp } : payment,
      ),
    }));
    notifyLocalWrite();
  }, []);
  const deleteFreezePeriod = useCallback((freezePeriodId: string) => {
    const timestamp = new Date().toISOString();
    setData((current) => ({
      ...current,
      freezePeriods: current.freezePeriods.map((period) =>
        period.id === freezePeriodId ? { ...period, deletedAt: timestamp, updatedAt: timestamp } : period,
      ),
    }));
    notifyLocalWrite();
  }, []);
  const deleteAttendance = useCallback((attendanceId: string) => {
    const timestamp = new Date().toISOString();
    setData((current) => ({
      ...current,
      attendance: current.attendance.map((record) =>
        record.id === attendanceId ? { ...record, deletedAt: timestamp, updatedAt: timestamp } : record,
      ),
    }));
    notifyLocalWrite();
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
      updateGym,
      updateMember,
      updateMembershipPlan,
      updateExpense,
      updateSettings,
      updateSubscription,
    ],
  );

  const errorLocale = data.settings.locale ?? DEFAULT_LOCALE;
  const errorDirection = errorLocale === "ar" ? "rtl" : "ltr";

  return (
    <GymDataContext.Provider value={value}>
      {dataLoadError ? (
        <DataLoadErrorScreen
          title={translateDashboardMessage(errorLocale, "dataLoadErrorTitle")}
          message={dataLoadError}
          hint={translateDashboardMessage(errorLocale, "dataLoadErrorHint")}
          retryLabel={translateDashboardMessage(errorLocale, "retry")}
          restoreLabel={translateDashboardMessage(errorLocale, "restoreBackup")}
          direction={errorDirection}
          onRetry={retryLoad}
          onRestoreBackup={restoreBackup}
        />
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
