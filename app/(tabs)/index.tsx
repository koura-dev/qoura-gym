import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { useNetInfo } from "@react-native-community/netinfo";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Text } from "@/components/FontText";
import { SafeAreaView } from "react-native-safe-area-context";
import { countAttendanceForDay } from "@/domain/calculations/attendance";
import { summarizeSubscriptionWithBalance } from "@/domain/calculations/subscriptions";
import type { Member, MembershipStatus, Subscription } from "@/domain/models";
import { useGymData } from "@/data/GymDataProvider";
import type { MemberFilter } from "@/features/members/types";
import { useLocale } from "@/localization/LocaleProvider";
import { formatNumber } from "@/localization/formatNumbers";
import { colors, fontFamilies, radii, spacing } from "@/theme/tokens";
import { useResponsiveLayout } from "@/theme/useResponsiveLayout";
import { useSecuredAction } from "@/security/useSecuredAction";
import { PinGateModal } from "@/features/security/PinGateModal";

type AttentionItem = {
  member: Member;
  subscription: Subscription;
  status: MembershipStatus;
  daysRemaining: number;
  remainingAmount: number;
  hasOutstandingBalance: boolean;
};
type IconName = ComponentProps<typeof Ionicons>["name"];

export default function DashboardScreen() {
  const router = useRouter();
  const { direction, locale, t, toggleLocale } = useLocale();
  const { data } = useGymData();
  const { isWide, contentStyle } = useResponsiveLayout();
  const network = useNetInfo();
  const [now] = useState(() => new Date());
  const [financialVisible, setFinancialVisible] = useState(true);
  const { modalVisible, runSecured, handleSuccess, handleClose } = useSecuredAction();
  const offline = network.isConnected === false || network.isInternetReachable === false;
  const unreadNotificationCount = data.notifications
    .filter((notification) => !notification.deletedAt)
    .filter((notification) => notification.status === "new")
    .length;

  const memberById = useMemo(
    () => new Map(
      data.members
        .filter((member) => !member.deletedAt)
        .map((member) => [member.id, member])
    ),
    [data.members],
  );
  const currentSubscriptions = useMemo(() => {
    const latestByMember = new Map<string, Subscription>();
    for (const subscription of data.subscriptions) {
      if (subscription.deletedAt) continue;
      const current = latestByMember.get(subscription.memberId);
      if (!current || Date.parse(subscription.endsAt) > Date.parse(current.endsAt)) {
        latestByMember.set(subscription.memberId, subscription);
      }
    }
    return Array.from(latestByMember.values());
  }, [data.subscriptions]);

  const activePayments = useMemo(
    () => data.payments.filter((payment) => !payment.deletedAt),
    [data.payments],
  );
  const activeExpenses = useMemo(
    () => data.expenses.filter((expense) => !expense.deletedAt),
    [data.expenses],
  );
  const activeAttendance = useMemo(
    () => data.attendance.filter((record) => !record.deletedAt),
    [data.attendance],
  );

  const summaries = useMemo(
    () =>
      currentSubscriptions.map((subscription) => {
        const summary = summarizeSubscriptionWithBalance(
          subscription,
          activePayments,
          now,
          data.settings.reminderDaysBeforeExpiry,
        );
        return { subscription, ...summary };
      }),
    [currentSubscriptions, activePayments, data.settings.reminderDaysBeforeExpiry, now],
  );
  const attendanceToday = countAttendanceForDay(activeAttendance, now.toISOString().slice(0, 10));
  const activeMembersCount = summaries.filter(
    (summary) => summary.status === "active" || summary.status === "expiring",
  ).length;
  const expiringCount = summaries.filter((summary) => summary.status === "expiring").length;
  const expiredCount = summaries.filter((summary) => summary.status === "expired").length;

  const attentionItems = useMemo(() => {
    const priority: Record<MembershipStatus, number> = {
      expiring: 0,
      expired: 1,
      frozen: 2,
      active: 3,
    };
    return summaries
      .filter(
        (summary) =>
          summary.status === "expiring" ||
          summary.status === "expired" ||
          summary.hasOutstandingBalance,
      )
      .sort((left, right) => {
        const priorityDifference = priority[left.status] - priority[right.status];
        if (priorityDifference !== 0) {
          return priorityDifference;
        }
        return left.daysRemaining - right.daysRemaining;
      })
      .map((summary) => ({
        ...summary,
        member: memberById.get(summary.subscription.memberId),
      }))
      .filter((item): item is typeof item & { member: Member } => Boolean(item.member));
  }, [memberById, summaries]);

  const latestAttendance = useMemo(
    () =>
      [...activeAttendance]
        .sort(
          (left, right) =>
            Date.parse(right.checkedInAt) - Date.parse(left.checkedInAt),
        )
        .slice(0, 5),
    [activeAttendance],
  );

  const todayKey = now.toISOString().slice(0, 10);
  const incomeToday = activePayments
    .filter((payment) => payment.paidAt.slice(0, 10) === todayKey)
    .reduce((sum, payment) => sum + payment.amount, 0);
  const expensesToday = activeExpenses
    .filter((expense) => expense.occurredAt.slice(0, 10) === todayKey)
    .reduce((sum, expense) => sum + expense.amount, 0);
  const dateLocale = locale === "ar" ? "ar-EG-u-nu-latn" : "en-US";
  const todayLabel = new Intl.DateTimeFormat(dateLocale, {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(now);

  function navigateToMembers(filter: MemberFilter = "all", intent?: "add") {
    router.push({
      pathname: "/(tabs)/members",
      params: intent ? { filter, intent } : { filter },
    });
  }

  function openMember(memberId: string) {
    router.push({ pathname: "/members/[memberId]", params: { memberId } });
  }

  function openNotifications() {
    router.push("/notifications");
  }



  function formatMoney(amount: number): string {
    const formatted = formatNumber(amount);
    return locale === "ar"
      ? `${formatted} ${t("currencyUnit")}`
      : `${t("currencyUnit")} ${formatted}`;
  }

  function statusLabel(status: MembershipStatus): string {
    switch (status) {
      case "active":
        return t("statusActive");
      case "expiring":
        return t("statusExpiring");
      case "expired":
        return t("statusExpired");
      case "frozen":
        return t("statusFrozen");
    }
  }

  function statusColor(status: MembershipStatus): string {
    switch (status) {
      case "active":
        return colors.active;
      case "expiring":
        return colors.expiring;
      case "expired":
        return colors.expired;
      case "frozen":
        return colors.textMuted;
    }
  }

  function summaryLine(item: AttentionItem): string {
    if (item.status === "expired") {
      return t("expiredDays", { count: formatNumber(Math.abs(item.daysRemaining)) });
    }
    if (item.status === "expiring") {
      return item.daysRemaining === 0
        ? t("expiresToday")
        : t("remainingDays", { count: formatNumber(item.daysRemaining) });
    }
    if (item.hasOutstandingBalance) {
      return t("amountDue", { amount: formatMoney(item.remainingAmount) });
    }
    return statusLabel(item.status);
  }

  const directionStyle = { direction } as const;

  return (
    <SafeAreaView edges={["top"]} style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={[styles.content, contentStyle, directionStyle]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.header, directionStyle]}>
          <Image
            accessibilityLabel={t("brandName")}
            source={require("../../Symbol Only.png")}
            resizeMode="contain"
            style={styles.logo}
          />
          <View style={styles.headerText}>
            <Text style={[styles.clubName, { writingDirection: direction }]}>
              {data.gym.name || t("clubName")}
            </Text>
            <Text style={[styles.dateText, { writingDirection: direction }]}>{todayLabel}</Text>
          </View>
          <View style={styles.headerActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t(locale === "ar" ? "switchToEnglish" : "switchToArabic")}
              onPress={toggleLocale}
              style={({ pressed }) => [styles.languageButton, pressed && styles.pressed]}
            >
              <Text style={styles.languageText}>{locale === "ar" ? "EN" : "ع"}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("notifications")}
              onPress={openNotifications}
              style={({ pressed }) => [styles.notificationButton, pressed && styles.pressed]}
            >
              <Ionicons name="notifications-outline" size={21} color={colors.text} />
              {unreadNotificationCount > 0 ? (
                <View style={styles.notificationBadge}>
                  <Text style={styles.notificationBadgeText}>
                    {formatNumber(unreadNotificationCount)}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          </View>
        </View>

        <View style={[styles.statusRow, directionStyle]}>
          <View style={styles.localBadge}>
            <View style={styles.localDot} />
            <Text style={styles.localText}>{t("local")}</Text>
          </View>
          {offline ? (
            <View style={styles.offlineBadge}>
              <Text style={styles.offlineBadgeText}>{t("offlineTitle")}</Text>
            </View>
          ) : null}
        </View>

        {offline ? (
          <View style={[styles.offlineCard, directionStyle]}>
            <Ionicons name="cloud-offline-outline" size={24} color={colors.primary} />
            <View style={styles.flexText}>
              <Text style={[styles.offlineTitle, { writingDirection: direction }]}>
                {t("offlineTitle")}
              </Text>
              <Text style={[styles.offlineMessage, { writingDirection: direction }]}>
                {t("offlineMessage")}
              </Text>
            </View>
          </View>
        ) : null}

        <View style={styles.section}>
          <SectionHeading title={t("quickActions")} direction={direction} />
          <View style={[styles.quickActions, directionStyle]}>
            <QuickAction
              icon="qr-code-outline"
              label={t("scanQr")}
              width={isWide ? "23%" : "47%"}
              onPress={() => router.push("/attendance/scan")}
              primary
            />
            <QuickAction
              icon="person-add-outline"
              label={t("addMember")}
              width={isWide ? "23%" : "47%"}
              onPress={() => navigateToMembers("all", "add")}
            />
            <QuickAction
              icon="refresh-outline"
              label={t("renewSubscription")}
              width={isWide ? "23%" : "47%"}
              onPress={() => navigateToMembers("expiring")}
            />
            <QuickAction
              icon="checkmark-done-outline"
              label={t("manualAttendance")}
              width={isWide ? "23%" : "47%"}
              onPress={() => router.push("/attendance/scan")}
            />
          </View>
        </View>

        {data.members.length === 0 ? (
          <EmptyState
            title={t("noMembers")}
            description={t("noMembersCaption")}
            direction={direction}
          />
        ) : (
          <>
            <View style={styles.section}>
              <View style={[styles.statsGrid, directionStyle]}>
                <StatCard
                  icon="people-outline"
                  label={t("activeMembers")}
                  value={formatNumber(activeMembersCount)}
                  color={colors.active}
                  direction={direction}
                  onPress={() => navigateToMembers("active")}
                  t={t}
                  width={isWide ? "23%" : "47%"}
                />
                <StatCard
                  icon="checkmark-circle-outline"
                  label={t("attendanceToday")}
                  value={formatNumber(attendanceToday)}
                  color={colors.text}
                  direction={direction}
                  onPress={() => router.push("/attendance/scan")}
                  t={t}
                  width={isWide ? "23%" : "47%"}
                />
                <StatCard
                  icon="hourglass-outline"
                  label={t("expiringSoon")}
                  value={formatNumber(expiringCount)}
                  color={colors.expiring}
                  direction={direction}
                  onPress={() => navigateToMembers("expiring")}
                  t={t}
                  width={isWide ? "23%" : "47%"}
                />
                <StatCard
                  icon="close-circle-outline"
                  label={t("expiredMembers")}
                  value={formatNumber(expiredCount)}
                  color={colors.expired}
                  direction={direction}
                  onPress={() => navigateToMembers("expired")}
                  t={t}
                  width={isWide ? "23%" : "47%"}
                />
              </View>
            </View>

            <View style={styles.section}>
              <SectionHeading
                title={t("needsAttention")}
                action={t("viewAll")}
                direction={direction}
                onAction={navigateToMembers}
              />
              {attentionItems.length === 0 ? (
                <EmptyState title={t("noAttention")} direction={direction} compact />
              ) : (
                attentionItems.slice(0, 5).map((item) => (
                  <AttentionCard
                    key={item.subscription.id}
                    item={item}
                    direction={direction}
                    statusLabel={statusLabel(item.status)}
                    statusColor={statusColor(item.status)}
                    detail={summaryLine(item)}
                    onOpen={() => openMember(item.member.id)}
                    onRenew={() => openMember(item.member.id)}
                    onPayment={() => router.push("/(tabs)/finance")}
                    t={t}
                    formatMoney={formatMoney}
                  />
                ))
              )}
            </View>

            <View style={styles.section}>
              <SectionHeading title={t("financialSummary")} direction={direction} />
              <View style={[styles.financeCard, directionStyle]}>
                <View style={styles.financeText}>
                  {financialVisible ? (
                    <View style={[styles.financeValues, directionStyle]}>
                      <FinanceValue
                        label={t("todayIncome")}
                        value={formatMoney(incomeToday)}
                        direction={direction}
                        color={colors.active}
                      />
                      <FinanceValue
                        label={t("todayExpenses")}
                        value={formatMoney(expensesToday)}
                        direction={direction}
                        color={colors.text}
                      />
                    </View>
                  ) : (
                    <>
                      <Text style={styles.maskedAmount} accessibilityLabel={t("financialSummary")}>
                        ••••
                      </Text>
                      <Text style={[styles.financeHint, { writingDirection: direction }]}>
                        {t("financialSummary")}
                      </Text>
                    </>
                  )}
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t(financialVisible ? "hideFinancial" : "showFinancial")}
                  onPress={() => setFinancialVisible((visible) => !visible)}
                  style={({ pressed }) => [
                    styles.outlineAction,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.pinActionText,
                      styles.outlineActionText,
                      { writingDirection: direction },
                    ]}
                  >
                    {t(financialVisible ? "hideFinancial" : "showFinancial")}
                  </Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.section}>
              <SectionHeading title={t("lastAttendance")} direction={direction} />
              {latestAttendance.length === 0 ? (
                <EmptyState title={t("noAttendance")} direction={direction} compact />
              ) : (
                <View style={styles.attendanceCard}>
                  {latestAttendance.map((record, index) => {
                    const member = memberById.get(record.memberId);
                    const current = summaries.find(
                      (summary) => summary.subscription.memberId === record.memberId,
                    );
                    const dotColor = current ? statusColor(current.status) : colors.textMuted;
                    const timeLabel = new Intl.DateTimeFormat(dateLocale, {
                      hour: "numeric",
                      minute: "2-digit",
                    }).format(new Date(record.checkedInAt));
                    return (
                      <View
                        key={record.id}
                        style={[
                          styles.attendanceRow,
                          directionStyle,
                          index < latestAttendance.length - 1 && styles.attendanceDivider,
                        ]}
                      >
                        <View style={[styles.attendanceMember, directionStyle]}>
                          <View style={[styles.statusDot, { backgroundColor: dotColor }]} />
                          <Text
                            style={[styles.attendanceName, { writingDirection: direction }]}
                          >
                            {member?.name ?? t("unknownMember")}
                          </Text>
                        </View>
                        <Text style={styles.attendanceTime}>{timeLabel}</Text>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

interface SectionHeadingProps {
  title: string;
  direction: "rtl" | "ltr";
  action?: string;
  onAction?: () => void;
}

function SectionHeading({ title, direction, action, onAction }: SectionHeadingProps) {
  return (
    <View style={[styles.sectionHeading, { direction }]}>
      <Text style={[styles.sectionTitle, { writingDirection: direction }]}>{title}</Text>
      {action && onAction ? (
        <Pressable accessibilityRole="button" onPress={onAction} hitSlop={8}>
          <Text style={styles.sectionAction}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

interface QuickActionProps {
  icon: IconName;
  label: string;
  onPress: () => void;
  width: string;
  primary?: boolean;
}

function QuickAction({ icon, label, onPress, width, primary = false }: QuickActionProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.quickAction,
        { width },
        primary && styles.quickActionPrimary,
        pressed && styles.pressed,
      ]}
    >
      <Ionicons
        name={icon}
        size={25}
        color={primary ? colors.primaryText : colors.primary}
      />
      <Text
        style={[styles.quickActionLabel, primary && styles.quickActionLabelPrimary]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

interface StatCardProps {
  icon: IconName;
  label: string;
  value: string;
  color: string;
  direction: "rtl" | "ltr";
  onPress: () => void;
  t: ReturnType<typeof useLocale>["t"];
  width: string;
}

function StatCard({ icon, label, value, color, direction, onPress, t, width }: StatCardProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("statAccessibility", { label, value })}
      onPress={onPress}
      style={({ pressed }) => [styles.statCard, { width }, pressed && styles.pressed]}
    >
      <View style={[styles.statAccent, { backgroundColor: color }]} />
      <View style={[styles.statContent, { direction }]}>
        <Ionicons name={icon} size={19} color={color} />
        <Text style={[styles.statValue, { color }]}>{value}</Text>
        <Text style={[styles.statLabel, { writingDirection: direction }]}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

interface AttentionCardProps {
  item: AttentionItem;
  direction: "rtl" | "ltr";
  statusLabel: string;
  statusColor: string;
  detail: string;
  onOpen: () => void;
  onRenew: () => void;
  onPayment: () => void;
  t: ReturnType<typeof useLocale>["t"];
  formatMoney: (amount: number) => string;
}

function AttentionCard({
  item,
  direction,
  statusLabel,
  statusColor,
  detail,
  onOpen,
  onRenew,
  onPayment,
  t,
  formatMoney,
}: AttentionCardProps) {
  const initials = item.member.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("");

  return (
    <View style={styles.attentionCard}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={item.member.name}
        onPress={onOpen}
        style={({ pressed }) => [styles.attentionInfo, { direction }, pressed && styles.pressed]}
      >
        <View style={[styles.avatar, { borderColor: statusColor }]}>
          <Text style={[styles.avatarText, { color: statusColor }]}>{initials}</Text>
        </View>
        <View style={styles.attentionText}>
          <Text
            style={[styles.memberName, { writingDirection: direction }]}
          >
            {item.member.name}
          </Text>
          <Text style={[styles.attentionDetail, { writingDirection: direction }]}>
            {detail}
          </Text>
        </View>
        <View style={[styles.statusPill, { backgroundColor: `${statusColor}20` }]}>
          <Text style={[styles.statusPillText, { color: statusColor, writingDirection: direction }]}>
            {statusLabel}
          </Text>
        </View>
      </Pressable>
      {item.hasOutstandingBalance ? (
        <Text style={[styles.balanceLine, { writingDirection: direction }]}>
          {t("amountDue", {
            amount: formatMoney(item.remainingAmount),
          })}
        </Text>
      ) : null}
      <View style={[styles.attentionActions, { direction }]}>
        <MiniAction label={t("renew")} onPress={onRenew} color={colors.expiring} />
        <MiniAction label={t("payment")} onPress={onPayment} color={colors.balance} />
      </View>
    </View>
  );
}

interface MiniActionProps {
  label: string;
  onPress: () => void;
  color: string;
}

function MiniAction({ label, onPress, color }: MiniActionProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.miniAction,
        { borderColor: `${color}80` },
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.miniActionText, { color }]}>
        {label}
      </Text>
    </Pressable>
  );
}

interface FinanceValueProps {
  label: string;
  value: string;
  direction: "rtl" | "ltr";
  color: string;
}

function FinanceValue({ label, value, direction, color }: FinanceValueProps) {
  return (
    <View style={styles.financeValue}>
      <Text style={[styles.financeLabel, { writingDirection: direction }]}>{label}</Text>
      <Text style={[styles.financeAmount, { color }]}>{value}</Text>
    </View>
  );
}

interface EmptyStateProps {
  title: string;
  description?: string;
  direction: "rtl" | "ltr";
  compact?: boolean;
}

function EmptyState({ title, description, direction, compact = false }: EmptyStateProps) {
  return (
    <View style={[styles.emptyState, compact && styles.emptyStateCompact]}>
      <Text style={[styles.emptyTitle, { writingDirection: direction }]}>{title}</Text>
      {description ? (
        <Text style={[styles.emptyDescription, { writingDirection: direction }]}>
          {description}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
    gap: spacing.lg,
  },
  header: {
    minHeight: 62,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  logo: {
    width: 52,
    height: 52,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  clubName: {
    color: colors.text,
    fontSize: 22,
    fontFamily: fontFamilies.heading,
  },
  dateText: {
    color: colors.textMuted,
    fontSize: 13,
    marginTop: 2,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  languageButton: {
    height: 42,
    minWidth: 42,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  languageText: {
    color: colors.text,
    fontWeight: "700",
  },
  notificationButton: {
    width: 42,
    height: 42,
    borderRadius: radii.pill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  notificationBadge: {
    position: "absolute",
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.expired,
  },
  notificationBadgeText: {
    color: colors.text,
    fontSize: 10,
    fontWeight: "800",
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  localBadge: {
    minHeight: 28,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.pill,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#10372D",
  },
  localDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.active,
  },
  localText: {
    color: colors.active,
    fontSize: 12,
    fontWeight: "700",
  },
  offlineBadge: {
    paddingHorizontal: spacing.sm,
    minHeight: 28,
    borderRadius: radii.pill,
    justifyContent: "center",
    backgroundColor: "#3A2028",
  },
  offlineBadgeText: {
    color: colors.expired,
    fontSize: 12,
    fontWeight: "700",
  },
  offlineCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.control,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  flexText: {
    flex: 1,
  },
  offlineTitle: {
    color: colors.text,
    fontWeight: "700",
  },
  offlineMessage: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  section: {
    gap: spacing.sm,
  },
  sectionHeading: {
    minHeight: 30,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 19,
    fontWeight: "800",
  },
  sectionAction: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: "700",
  },
  quickActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  quickAction: {
    minWidth: 0,
    minHeight: 84,
    paddingHorizontal: 4,
    paddingVertical: spacing.sm,
    borderRadius: radii.control,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  quickActionPrimary: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  quickActionLabel: {
    textAlign: "center",
    textAlignVertical: "center",
    lineHeight: 16,
    color: colors.text,
    fontSize: 11,
    fontWeight: "700",
  },
  quickActionLabelPrimary: {
    color: colors.primaryText,
  },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  statCard: {
    minHeight: 138,
    overflow: "hidden",
    borderRadius: radii.card,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statAccent: {
    height: 4,
    width: "100%",
  },
  statContent: {
    flex: 1,
    alignItems: "flex-start",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  statValue: {
    fontSize: 34,
    lineHeight: 40,
    fontWeight: "900",
  },
  statLabel: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: "600",
  },
  attentionCard: {
    padding: spacing.md,
    borderRadius: radii.card,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  attentionInfo: {
    minHeight: 48,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.sm,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceRaised,
  },
  avatarText: {
    fontSize: 19,
    fontWeight: "800",
  },
  attentionText: {
    flex: 1,
    minWidth: 0,
  },
  memberName: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "700",
  },
  attentionDetail: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 3,
  },
  statusPill: {
    maxWidth: "100%",
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: "700",
  },
  balanceLine: {
    color: colors.balance,
    fontSize: 13,
    fontWeight: "700",
  },
  attentionActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
  miniAction: {
    flex: 1,
    minWidth: 76,
    minHeight: 36,
    borderWidth: 1,
    borderRadius: radii.control,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xs,
  },
  miniActionText: {
    fontSize: 12,
    fontWeight: "700",
  },
  financeCard: {
    minHeight: 112,
    padding: spacing.md,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.md,
    borderRadius: radii.card,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: `${colors.primary}90`,
  },
  financeText: {
    flex: 1,
    minWidth: 0,
  },
  maskedAmount: {
    color: colors.text,
    fontSize: 28,
    letterSpacing: 7,
    fontWeight: "800",
  },
  financeHint: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 12,
  },
  financeValues: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md,
  },
  financeValue: {
    flex: 1,
    gap: 5,
  },
  financeLabel: {
    color: colors.textMuted,
    fontSize: 12,
  },
  financeAmount: {
    fontSize: 16,
    fontWeight: "800",
  },
  pinAction: {
    minHeight: 42,
    paddingHorizontal: spacing.md,
    borderRadius: radii.control,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primary,
  },
  pinActionText: {
    color: colors.primaryText,
    fontSize: 13,
    fontWeight: "800",
  },
  outlineAction: {
    minHeight: 42,
    paddingHorizontal: spacing.md,
    borderRadius: radii.control,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.primary,
  },
  outlineActionText: {
    color: colors.primary,
  },
  attendanceCard: {
    paddingHorizontal: spacing.md,
    borderRadius: radii.card,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  attendanceRow: {
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  attendanceDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  attendanceMember: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  attendanceName: {
    flex: 1,
    color: colors.text,
    fontSize: 14,
    fontWeight: "600",
  },
  attendanceTime: {
    color: colors.textMuted,
    fontSize: 13,
    marginStart: spacing.md,
  },
  emptyState: {
    minHeight: 130,
    padding: spacing.lg,
    borderRadius: radii.card,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  emptyStateCompact: {
    minHeight: 76,
    padding: spacing.md,
  },
  emptyTitle: {
    color: colors.textMuted,
    textAlign: "center",
    fontWeight: "600",
  },
  emptyDescription: {
    marginTop: spacing.xs,
    color: colors.textMuted,
    fontSize: 12,
    textAlign: "center",
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.76,
  },
});
