import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Text } from "@/components/FontText";
import { SafeAreaView } from "react-native-safe-area-context";
import { useGymData } from "@/data/GymDataProvider";
import { newId } from "@/domain/ids";
import type { Expense, PaymentMethod } from "@/domain/models";
import { ExpenseModal } from "@/features/finance/ExpenseModal";
import { ReportExportModal } from "@/features/finance/ReportExportModal";
import {
  buildMemberListItems,
  getMemberStatusColor,
  getMemberStatusLabel,
} from "@/features/members/memberList";
import { useLocale } from "@/localization/LocaleProvider";
import { formatNumber } from "@/localization/formatNumbers";
import { colors, fontFamilies, radii, spacing } from "@/theme/tokens";
import type { ReportPeriod } from "@/reports/reportDocuments";
import { useResponsiveLayout } from "@/theme/useResponsiveLayout";
import { useSecuredAction } from "@/security/useSecuredAction";
import { PinGateModal } from "@/features/security/PinGateModal";

type Period = ReportPeriod;
type FinanceTransaction =
  | {
      id: string;
      kind: "payment";
      title: string;
      subtitle: string;
      occurredAt: string;
      amount: number;
    }
  | {
      id: string;
      kind: "expense";
      title: string;
      subtitle: string;
      occurredAt: string;
      amount: number;
      expense: Expense;
    };

const periods: Period[] = ["today", "month", "all"];
const periodMessage: Record<Period, Parameters<ReturnType<typeof useLocale>["t"]>[0]> = {
  today: "periodToday",
  month: "periodMonth",
  all: "periodAll",
};
const paymentMethodMessage: Record<PaymentMethod, Parameters<ReturnType<typeof useLocale>["t"]>[0]> = {
  cash: "paymentMethodCash",
  card: "paymentMethodCard",
  transfer: "paymentMethodTransfer",
  other: "paymentMethodOther",
};
const maskedAmount = "••••";

export default function FinanceScreen() {
  const router = useRouter();
  const { direction, locale, t } = useLocale();
  const { isWide, contentStyle } = useResponsiveLayout();
  const {
    data,
    isDataReady,
    addExpense,
    updateExpense,
    deleteExpense,
  } = useGymData();
  const [period, setPeriod] = useState<Period>("today");
  const [unlocked, setUnlocked] = useState(true);
  const { modalVisible, runSecured, handleSuccess, handleClose } = useSecuredAction();
  const [reportExportVisible, setReportExportVisible] = useState(false);
  const [expenseModalVisible, setExpenseModalVisible] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [now, setNow] = useState(() => new Date());
  const dateKey = now.toISOString().slice(0, 10);
  const monthKey = dateKey.slice(0, 7);
  const dateLocale = locale === "ar" ? "ar-EG-u-nu-latn" : "en-US";

  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(interval);
  }, []);

  const memberItems = useMemo(() => buildMemberListItems(data, now), [data, now]);
  const dueMembers = useMemo(
    () => memberItems.filter((item) => item.hasOutstandingBalance),
    [memberItems],
  );
  const dueTotal = dueMembers.reduce((total, item) => total + item.remainingAmount, 0);
  const periodPayments = useMemo(
    () =>
      data.payments
        .filter((payment) => !payment.deletedAt)
        .filter((payment) => {
          if (period === "today") {
            return payment.paidAt.slice(0, 10) === dateKey;
          }
          if (period === "month") {
            return payment.paidAt.slice(0, 7) === monthKey;
          }
          return true;
        }),
    [data.payments, dateKey, monthKey, period],
  );
  const periodExpenses = useMemo(
    () =>
      data.expenses
        .filter((expense) => !expense.deletedAt)
        .filter((expense) => {
          if (period === "today") {
            return expense.occurredAt.slice(0, 10) === dateKey;
          }
          if (period === "month") {
            return expense.occurredAt.slice(0, 7) === monthKey;
          }
          return true;
        }),
    [data.expenses, dateKey, monthKey, period],
  );
  const income = periodPayments.reduce((total, payment) => total + payment.amount, 0);
  const expensesTotal = periodExpenses.reduce((total, expense) => total + expense.amount, 0);
  const netIncome = income - expensesTotal;
  const transactions = useMemo<FinanceTransaction[]>(() => {
    const memberById = new Map(data.members.map((member) => [member.id, member]));
    const paymentItems: FinanceTransaction[] = periodPayments.map((payment) => ({
      id: payment.id,
      kind: "payment",
      title: memberById.get(payment.memberId)?.name ?? t("unknownMember"),
      subtitle: `${t("paymentRecord")} · ${t(paymentMethodMessage[payment.method])}`,
      occurredAt: payment.paidAt,
      amount: payment.amount,
    }));
    const expenseItems: FinanceTransaction[] = periodExpenses.map((expense) => ({
      id: expense.id,
      kind: "expense",
      title: expense.title ?? expense.category,
      subtitle: `${t("expenseRecord")} · ${expense.category}`,
      occurredAt: expense.occurredAt,
      amount: expense.amount,
      expense,
    }));
    return [...paymentItems, ...expenseItems].sort(
      (left, right) => Date.parse(right.occurredAt) - Date.parse(left.occurredAt),
    );
  }, [data.members, periodExpenses, periodPayments, t]);

  function formatMoney(amount: number): string {
    return `${formatNumber(amount)} ${data.gym.currency}`;
  }

  function formatDate(value: string): string {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) {
      return "—";
    }
    return new Intl.DateTimeFormat(dateLocale, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  }

  function openAddExpense() {
    setEditingExpense(null);
    setExpenseModalVisible(true);
  }

  function openEditExpense(expense: Expense) {
    setEditingExpense(expense);
    setExpenseModalVisible(true);
  }

  function saveExpense(
    title: string,
    amount: number,
    category: string,
    occurredAt: string,
    note: string,
  ) {
    const timestamp = new Date().toISOString();
    const expense: Expense = {
      id: editingExpense?.id ?? newId(),
      title,
      amount,
      category,
      occurredAt,
      updatedAt: timestamp,
      deletedAt: null,
      ...(note ? { note } : {}),
    };
    if (editingExpense) {
      updateExpense(expense);
    } else {
      addExpense(expense);
    }
    Alert.alert(t("financeTitle"), t("expenseSaved"));
    return null;
  }

  function confirmDeleteExpense(expense: Expense) {
    Alert.alert(t("deleteExpense"), t("confirmDeleteExpense"), [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("deleteExpense"),
        style: "destructive",
        onPress: () => deleteExpense(expense.id),
      },
    ]);
  }

  function openMember(memberId: string) {
    router.push({ pathname: "/members/[memberId]", params: { memberId } });
  }

  return (
    <SafeAreaView edges={["top"]} style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={[styles.content, contentStyle, { direction }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.header, { direction }]}>
          <View style={styles.headingText}>
            <Text style={styles.title}>{t("financeTitle")}</Text>
            <Text style={styles.localStatus}>{t("local")}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={unlocked ? t("lockNumbers") : t("unlockNumbers")}
            onPress={() => {
              if (unlocked) {
                setUnlocked(false);
              } else {
                runSecured(() => setUnlocked(true));
              }
            }}
            style={({ pressed }) => [styles.lockButton, pressed && styles.pressed]}
          >
            <Ionicons
              name={unlocked ? "lock-open-outline" : "lock-closed-outline"}
              size={18}
              color={colors.primary}
            />
            <Text style={styles.lockButtonText}>
              {unlocked ? t("lockNumbers") : t("unlockNumbers")}
            </Text>
          </Pressable>
        </View>

        <View style={[styles.periods, { direction }]}>
          {periods.map((candidate) => (
            <Pressable
              key={candidate}
              accessibilityRole="button"
              accessibilityState={{ selected: period === candidate }}
              onPress={() => setPeriod(candidate)}
              style={[styles.periodButton, period === candidate && styles.periodSelected]}
            >
              <Text
                style={[
                  styles.periodText,
                  period === candidate && styles.periodTextSelected,
                ]}
              >
                {t(periodMessage[candidate])}
              </Text>
            </Pressable>
          ))}
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => setReportExportVisible(true)}
          disabled={!isDataReady}
          style={({ pressed }) => [
            styles.reportExportButton,
            !isDataReady && styles.disabled,
            pressed && styles.pressed,
          ]}
        >
          <View style={styles.reportExportIcon}>
            <Ionicons name="download-outline" size={19} color={colors.primaryText} />
          </View>
          <View style={styles.reportExportCopy}>
            <Text style={styles.reportExportTitle}>{t("exportReports")}</Text>
            <Text style={styles.reportExportDescription}>
              {t("reportExportDescription")}
            </Text>
          </View>
          <Ionicons
            name={direction === "rtl" ? "chevron-back" : "chevron-forward"}
            size={18}
            color={colors.textMuted}
          />
        </Pressable>



        <View style={[styles.metricsGrid, { direction }]}>
          <FinanceMetric
            icon="trending-up-outline"
            label={t("incomeTotal")}
            value={unlocked ? formatMoney(income) : maskedAmount}
            color={colors.active}
            width={isWide ? "23%" : "47%"}
          />
          <FinanceMetric
            icon="trending-down-outline"
            label={t("expenseTotal")}
            value={unlocked ? formatMoney(expensesTotal) : maskedAmount}
            color={colors.expired}
            width={isWide ? "23%" : "47%"}
          />
          <FinanceMetric
            icon="analytics-outline"
            label={t("netIncome")}
            value={unlocked ? formatMoney(netIncome) : maskedAmount}
            color={colors.primary}
            width={isWide ? "23%" : "47%"}
          />
          <FinanceMetric
            icon="wallet-outline"
            label={t("outstandingTotal")}
            value={unlocked ? formatMoney(dueTotal) : maskedAmount}
            color={colors.balance}
            width={isWide ? "23%" : "47%"}
          />
        </View>

        <View style={styles.section}>
          <View style={[styles.sectionHeader, { direction }]}>
            <Text style={styles.sectionTitle}>{t("dueMembers")}</Text>
            <Text style={styles.sectionCount}>{formatNumber(dueMembers.length)}</Text>
          </View>
          {dueMembers.length > 0 ? (
            dueMembers.map((item) => (
              <View key={item.member.id} style={[styles.dueCard, { direction }]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("openMemberProfile", { name: item.member.name })}
                  onPress={() => openMember(item.member.id)}
                  style={styles.dueIdentity}
                >
                  <View
                    style={[
                      styles.dueAvatar,
                      { borderColor: getMemberStatusColor(item.status) },
                    ]}
                  >
                    <Text
                      style={[
                        styles.dueInitial,
                        { color: getMemberStatusColor(item.status) },
                      ]}
                    >
                      {item.member.name.trim().slice(0, 1)}
                    </Text>
                  </View>
                  <View style={styles.dueInfo}>
                    <Text style={styles.dueName}>{item.member.name}</Text>
                    <Text
                      style={[
                        styles.dueStatus,
                        { color: getMemberStatusColor(item.status) },
                      ]}
                    >
                      {getMemberStatusLabel(item.status, t)}
                    </Text>
                  </View>
                  <Text style={styles.dueAmount}>
                    {unlocked ? formatMoney(item.remainingAmount) : maskedAmount}
                  </Text>
                </Pressable>
                <View style={styles.dueActions}>
                  <SmallAction
                    icon="cash-outline"
                    label={t("payment")}
                    onPress={() => openMember(item.member.id)}
                    color={colors.balance}
                  />
                  <SmallAction
                    icon="person-outline"
                    label={t("openMemberProfile", { name: item.member.name })}
                    onPress={() => openMember(item.member.id)}
                    color={colors.accentCool}
                  />
                </View>
              </View>
            ))
          ) : (
            <View style={styles.emptyCard}>
              <Ionicons name="checkmark-circle-outline" size={24} color={colors.active} />
              <Text style={styles.emptyText}>{t("noDueMembers")}</Text>
            </View>
          )}
        </View>

        <View style={styles.section}>
          <View style={[styles.sectionHeader, { direction }]}>
            <Text style={styles.sectionTitle}>{t("transactions")}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={openAddExpense}
              style={({ pressed }) => [styles.addExpenseButton, pressed && styles.pressed]}
            >
              <Ionicons name="add" size={17} color={colors.primaryText} />
              <Text style={styles.addExpenseText}>{t("addExpense")}</Text>
            </Pressable>
          </View>
          {transactions.length > 0 ? (
            transactions.map((transaction) => (
              <View key={`${transaction.kind}-${transaction.id}`} style={[styles.transaction, { direction }]}>
                <View
                  style={[
                    styles.transactionIcon,
                    {
                      backgroundColor:
                        transaction.kind === "payment" ? "#10372D" : "#3A2028",
                    },
                  ]}
                >
                  <Ionicons
                    name={transaction.kind === "payment" ? "arrow-down-outline" : "arrow-up-outline"}
                    size={18}
                    color={transaction.kind === "payment" ? colors.active : colors.expired}
                  />
                </View>
                <View style={styles.transactionInfo}>
                  <Text style={styles.transactionTitle}>
                    {transaction.title}
                  </Text>
                  <Text style={styles.transactionMeta}>
                    {transaction.subtitle} · {formatDate(transaction.occurredAt)}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.transactionAmount,
                    { color: transaction.kind === "payment" ? colors.active : colors.expired },
                  ]}
                >
                  {unlocked ? formatMoney(transaction.amount) : maskedAmount}
                </Text>
                {transaction.kind === "expense" ? (
                  <View style={styles.expenseActions}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t("editExpense")}
                      onPress={() => openEditExpense(transaction.expense)}
                      hitSlop={6}
                    >
                      <Ionicons name="create-outline" size={18} color={colors.textMuted} />
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t("deleteExpense")}
                      onPress={() => confirmDeleteExpense(transaction.expense)}
                      hitSlop={6}
                    >
                      <Ionicons name="trash-outline" size={18} color={colors.expired} />
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ))
          ) : (
            <View style={styles.emptyCard}>
              <Ionicons name="receipt-outline" size={23} color={colors.textMuted} />
              <Text style={styles.emptyText}>{t("noTransactions")}</Text>
            </View>
          )}
        </View>
      </ScrollView>

      <ExpenseModal
        visible={expenseModalVisible}
        expense={editingExpense}
        onClose={() => {
          setExpenseModalVisible(false);
          setEditingExpense(null);
        }}
        onSave={saveExpense}
      />
      <ReportExportModal
        visible={reportExportVisible}
        data={data}
        dataReady={isDataReady}
        financialUnlocked={unlocked}
        currentPeriod={period}
        onClose={() => setReportExportVisible(false)}
        onUnlockFinancial={() => setUnlocked(true)}
      />
      <PinGateModal
        visible={modalVisible}
        configured={true}
        onClose={handleClose}
        onSuccess={handleSuccess}
      />
    </SafeAreaView>
  );
}

interface FinanceMetricProps {
  icon: "trending-up-outline" | "trending-down-outline" | "analytics-outline" | "wallet-outline";
  label: string;
  value: string;
  color: string;
  width: string;
}

function FinanceMetric({ icon, label, value, color, width }: FinanceMetricProps) {
  return (
    <View style={[styles.metricCard, { width }]}>
      <View style={[styles.metricAccent, { backgroundColor: color }]} />
      <Ionicons name={icon} size={19} color={color} />
      <Text style={[styles.metricValue, { color }]}>
        {value}
      </Text>
      <Text style={styles.metricLabel}>
        {label}
      </Text>
    </View>
  );
}

interface SmallActionProps {
  icon: "cash-outline" | "person-outline" | "logo-whatsapp";
  label: string;
  color: string;
  onPress: () => void;
}

function SmallAction({ icon, label, color, onPress }: SmallActionProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.smallAction, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={15} color={color} />
      <Text style={[styles.smallActionText, { color }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: 110,
    gap: spacing.lg,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  headingText: {
    gap: 3,
  },
  title: {
    color: colors.text,
    fontSize: 24,
    fontFamily: fontFamilies.heading,
  },
  localStatus: {
    color: colors.active,
    fontSize: 11,
    fontWeight: "700",
  },
  lockButton: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  lockButtonText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: "800",
  },
  periods: {
    minHeight: 44,
    flexDirection: "row",
    gap: spacing.xs,
    padding: spacing.xs,
    borderRadius: radii.control,
    backgroundColor: colors.surface,
  },
  reportExportButton: {
    minHeight: 68,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  reportExportIcon: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.control,
    backgroundColor: colors.primary,
  },
  reportExportCopy: {
    flex: 1,
    gap: 2,
  },
  reportExportTitle: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "800",
  },
  reportExportDescription: {
    color: colors.textMuted,
    fontSize: 10,
    lineHeight: 15,
  },
  disabled: {
    opacity: 0.55,
  },
  periodButton: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.control,
  },
  periodSelected: {
    backgroundColor: colors.primary,
  },
  periodText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: "700",
  },
  periodTextSelected: {
    color: colors.primaryText,
  },
  lockNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  lockNoticeText: {
    flex: 1,
    color: colors.textMuted,
    fontSize: 12,
  },
  lockNoticeAction: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: "800",
  },
  metricsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  metricCard: {
    minHeight: 126,
    overflow: "hidden",
    justifyContent: "center",
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  metricAccent: {
    position: "absolute",
    top: 0,
    right: 0,
    left: 0,
    height: 3,
  },
  metricValue: {
    flexShrink: 1,
    textAlign: "center",
    fontSize: 19,
    fontWeight: "900",
    writingDirection: "ltr",
  },
  metricLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "700",
  },
  section: {
    gap: spacing.sm,
  },
  sectionHeader: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "800",
  },
  sectionCount: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: "800",
  },
  dueCard: {
    padding: spacing.sm,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: spacing.sm,
  },
  dueIdentity: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
    gap: spacing.sm,
  },
  dueAvatar: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderRadius: 20,
    backgroundColor: colors.surfaceRaised,
  },
  dueInitial: {
    fontSize: 15,
    fontWeight: "800",
  },
  dueInfo: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  dueName: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  dueStatus: {
    fontSize: 10,
    fontWeight: "700",
  },
  dueAmount: {
    color: colors.balance,
    fontSize: 12,
    fontWeight: "800",
    writingDirection: "ltr",
  },
  dueActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
    justifyContent: "flex-start",
    paddingTop: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  smallAction: {
    flexGrow: 1,
    flexBasis: "28%",
    minWidth: 78,
    minHeight: 32,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceRaised,
  },
  smallActionText: {
    fontSize: 10,
    fontWeight: "700",
    textAlign: "center",
  },
  emptyCard: {
    minHeight: 66,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    borderRadius: radii.control,
    backgroundColor: colors.surface,
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: 12,
  },
  addExpenseButton: {
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
  },
  addExpenseText: {
    color: colors.primaryText,
    fontSize: 11,
    fontWeight: "800",
  },
  transaction: {
    minHeight: 64,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  transactionIcon: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 18,
  },
  transactionInfo: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  transactionTitle: {
    color: colors.text,
    fontSize: 12,
    fontWeight: "700",
  },
  transactionMeta: {
    color: colors.textMuted,
    fontSize: 9,
  },
  transactionAmount: {
    flexShrink: 1,
    fontSize: 11,
    fontWeight: "800",
    writingDirection: "ltr",
  },
  expenseActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.lg,
    backgroundColor: "rgba(0,0,0,0.72)",
  },
  pinCard: {
    width: "100%",
    maxWidth: 380,
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  pinIcon: {
    width: 54,
    height: 54,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 27,
    backgroundColor: colors.surfaceRaised,
  },
  pinTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "800",
  },
  pinDescription: {
    color: colors.textMuted,
    fontSize: 12,
    textAlign: "center",
  },
  pinInput: {
    width: "100%",
    minHeight: 48,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    color: colors.text,
    fontSize: 18,
    letterSpacing: 8,
    textAlign: "center",
  },
  pinError: {
    width: "100%",
    color: colors.expired,
    fontSize: 12,
    textAlign: "center",
  },
  pinActions: {
    width: "100%",
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  pinCancel: {
    flex: 1,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.control,
    backgroundColor: colors.surfaceRaised,
  },
  pinCancelText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  pinSubmit: {
    flex: 1,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.control,
    backgroundColor: colors.primary,
  },
  pinSubmitText: {
    color: colors.primaryText,
    fontSize: 13,
    fontWeight: "800",
  },
  pressed: {
    opacity: 0.72,
  },
});
