import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { useEffect, useMemo, useState } from "react";
import { Alert, Linking, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text, TextInput } from "@/components/FontText";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useGymData } from "@/data/GymDataProvider";
import { registerAttendance } from "@/domain/calculations/attendance";
import { freezeSubscription, unfreezeSubscription } from "@/domain/calculations/freezing";
import { calculateRemainingAmount } from "@/domain/calculations/payments";
import { summarizeSubscription } from "@/domain/calculations/subscriptions";
import { newId } from "@/domain/ids";
import type { AttendanceRecord, FreezePeriod, Member, PaymentMethod, Subscription } from "@/domain/models";
import { addDaysToDate, parseDateInput } from "@/domain/dateInput";
import { MemberProfileModals, type ProfileModalError, type ProfileModalKind } from "@/features/members/MemberProfileModals";
import { MembershipQrCard } from "@/features/members/MembershipQrCard";
import { RenewSubscriptionModal } from "@/features/members/RenewSubscriptionModal";
import {
  getMemberDetail,
  getMemberStatusColor,
  getMemberStatusLabel,
  getPlanLabel,
  type Translate,
} from "@/features/members/memberList";
import { useLocale } from "@/localization/LocaleProvider";
import { formatNumber, normalizePhone, toLatinDigits } from "@/localization/formatNumbers";
import { colors, fontFamilies, radii, spacing } from "@/theme/tokens";
import { useResponsiveLayout } from "@/theme/useResponsiveLayout";

type ProfileTab = "payments" | "attendance" | "notes";
type IconName = ComponentProps<typeof Ionicons>["name"];

const paymentMethodMessage: Record<PaymentMethod, Parameters<ReturnType<typeof useLocale>["t"]>[0]> = {
  cash: "paymentMethodCash",
  card: "paymentMethodCard",
  transfer: "paymentMethodTransfer",
  other: "paymentMethodOther",
};

export default function MemberProfileScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ memberId?: string | string[] }>();
  const memberId = Array.isArray(params.memberId) ? params.memberId[0] : params.memberId;
  const { direction, locale, t } = useLocale();
  const { isTablet, contentStyle } = useResponsiveLayout(960);
  const {
    data,
    addSubscription,
    updateMember,
    archiveMember,
    updateSubscription,
    addPayment,
    addFreezePeriod,
    addAttendance,
  } = useGymData();
  const [activeTab, setActiveTab] = useState<ProfileTab>("payments");
  const [modal, setModal] = useState<ProfileModalKind>(null);
  const [renewModalVisible, setRenewModalVisible] = useState(false);
  const [notesDraft, setNotesDraft] = useState("");
  const [notesSaved, setNotesSaved] = useState(false);
  const now = new Date();

  const member = useMemo(
    () => data.members.find((candidate) => candidate.id === memberId && !candidate.archivedAt),
    [data.members, memberId],
  );
  const memberSubscriptions = useMemo(
    () => data.subscriptions
      .filter((subscription) => !subscription.deletedAt)
      .filter((subscription) => subscription.memberId === memberId),
    [data.subscriptions, memberId],
  );
  const currentSubscription = useMemo(
    () =>
      [...memberSubscriptions].sort(
        (left, right) => Date.parse(right.endsAt) - Date.parse(left.endsAt),
      )[0] ?? null,
    [memberSubscriptions],
  );
  const currentPlan = currentSubscription
    ? data.membershipPlans.find((plan) => plan.id === currentSubscription.planId) ?? null
    : null;
  const summary = currentSubscription
    ? summarizeSubscription(
        currentSubscription,
        now,
        data.settings.reminderDaysBeforeExpiry,
      )
    : null;
  const remainingAmount = memberSubscriptions.reduce(
    (total, subscription) => total + calculateRemainingAmount(subscription, data.payments),
    0,
  );
  const paymentTargets = useMemo(
    () =>
      memberSubscriptions
        .map((subscription) => ({
          subscription,
          due: calculateRemainingAmount(subscription, data.payments.filter((p) => !p.deletedAt)),
        }))
        .filter((entry) => entry.due > 0)
        .sort((left, right) => Date.parse(left.subscription.endsAt) - Date.parse(right.subscription.endsAt)),
    [data.payments, memberSubscriptions],
  );
  const paymentTarget = paymentTargets[0] ?? null;
  const memberPayments = useMemo(
    () =>
      data.payments
        .filter((payment) => !payment.deletedAt)
        .filter((payment) => payment.memberId === memberId)
        .sort((left, right) => Date.parse(right.paidAt) - Date.parse(left.paidAt)),
    [data.payments, memberId],
  );
  const memberAttendance = useMemo(
    () =>
      data.attendance
        .filter((record) => !record.deletedAt)
        .filter((record) => record.memberId === memberId)
        .sort((left, right) => Date.parse(right.checkedInAt) - Date.parse(left.checkedInAt)),
    [data.attendance, memberId],
  );
  const memberSubscriptionIds = useMemo(
    () => new Set(memberSubscriptions.map((subscription) => subscription.id)),
    [memberSubscriptions],
  );
  const freezeHistory = useMemo(
    () =>
      data.freezePeriods
        .filter((period) => !period.deletedAt)
        .filter((period) => memberSubscriptionIds.has(period.subscriptionId))
        .sort((left, right) => Date.parse(right.startsAt) - Date.parse(left.startsAt)),
    [data.freezePeriods, memberSubscriptionIds],
  );

  useEffect(() => {
    setNotesDraft(member?.notes ?? "");
    setNotesSaved(false);
  }, [member?.id]);

  if (!member) {
    return (
      <SafeAreaView edges={["top", "bottom"]} style={styles.safeArea}>
        <View style={styles.notFound}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("cancel")}
            onPress={() => router.back()}
            style={styles.backButton}
          >
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </Pressable>
          <Text style={styles.notFoundText}>{t("profileMemberNotFound")}</Text>
        </View>
      </SafeAreaView>
    );
  }

  const profileMember: Member = member;
  const statusColor = getMemberStatusColor(summary?.status ?? null);
  const statusLabel = getMemberStatusLabel(summary?.status ?? null, t);
  const directionStyle = { direction };
  const dateLocale = locale === "ar" ? "ar-EG-u-nu-latn" : "en-US";

  function formatDateTime(value: string, timeOnly = false): string {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) {
      return "—";
    }
    return new Intl.DateTimeFormat(
      dateLocale,
      timeOnly
        ? { hour: "2-digit", minute: "2-digit" }
        : { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" },
    ).format(date);
  }

  function formatMoney(amount: number): string {
    return `${formatNumber(amount)} ${data.gym.currency}`;
  }

  function openDeleteConfirmation() {
    Alert.alert(t("deleteMember"), t("confirmDeleteMember"), [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("deleteMember"),
        style: "destructive",
        onPress: () => {
          archiveMember(profileMember.id, new Date().toISOString());
          router.back();
        },
      },
    ]);
  }

  function saveEdit(name: string, phone: string): ProfileModalError | null {
    const normalizedPhone = toLatinDigits(phone).replace(/[^\d]/g, "");
    const isDuplicate = data.members.some((candidate) => {
      if (candidate.id === profileMember.id || candidate.archivedAt) {
        return false;
      }
      return toLatinDigits(candidate.phone).replace(/[^\d]/g, "") === normalizedPhone;
    });
    if (isDuplicate) {
      return "duplicatePhone";
    }
    updateMember({ ...profileMember, name, phone });
    return null;
  }

  function recordPayment(amount: number, method: PaymentMethod): ProfileModalError | null {
    if (!paymentTarget) {
      return "noDuePayments";
    }
    if (amount > paymentTarget.due) {
      return "invalidPaymentAmount";
    }
    const timestamp = new Date().toISOString();
    addPayment({
      id: newId(),
      memberId: profileMember.id,
      subscriptionId: paymentTarget.subscription.id,
      amount,
      method,
      paidAt: timestamp,
      updatedAt: timestamp,
      deletedAt: null,
    });
    Alert.alert(t("paymentTitle"), t("paymentRecorded"));
    return null;
  }

  function freezeMember(
    startsAt: string,
    endsAt: string,
    reason: string,
  ): ProfileModalError | null {
    if (!currentSubscription || !summary) {
      return "noCurrentSubscription";
    }
    if (summary.status === "expired" || summary.status === "frozen") {
      return "freezeFailed";
    }
    const startDate = parseDateInput(startsAt.slice(0, 10));
    const endDate = parseDateInput(endsAt.slice(0, 10));
    if (
      !startDate ||
      !endDate ||
      endDate.getTime() <= startDate.getTime() ||
      startDate.getTime() > Date.now()
    ) {
      return "invalidFreezeDates";
    }
    const timestamp = new Date().toISOString();
    const period: FreezePeriod = {
      id: newId(),
      subscriptionId: currentSubscription.id,
      startsAt: startDate.toISOString(),
      endsAt: endDate.toISOString(),
      updatedAt: timestamp,
      deletedAt: null,
      ...(reason ? { reason } : {}),
    };
    try {
      const result = freezeSubscription(
        currentSubscription,
        period,
        data.freezePeriods,
      );
      addFreezePeriod(result.freezePeriod);
      updateSubscription(result.subscription);
      Alert.alert(t("freezeTitle"), t("freezeSuccess"));
      return null;
    } catch (error) {
      return error instanceof Error && error.message.includes("overlaps")
        ? "freezeConflict"
        : "freezeFailed";
    }
  }

  function resumeMember() {
    if (!currentSubscription || summary?.status !== "frozen") {
      Alert.alert(t("resumeSubscription"), t("noCurrentSubscription"));
      return;
    }
    try {
      updateSubscription(
        unfreezeSubscription(
          currentSubscription,
          new Date(),
          data.settings.reminderDaysBeforeExpiry,
        ),
      );
      Alert.alert(t("resumeSubscription"), t("resumeSuccess"));
    } catch (error) {
      Alert.alert(
        t("resumeSubscription"),
        error instanceof Error ? error.message : t("freezeFailed"),
      );
    }
  }

  function renewMember() {
    if (!data.membershipPlans.some((candidate) => candidate.isActive)) {
      Alert.alert(t("renewSubscription"), t("selectMembershipPlan"));
      return;
    }
    setRenewModalVisible(true);
  }

  function completeRenewal(planId: string, startsAt: string, initialPayment: number) {
    const plan = data.membershipPlans.find(
      (candidate) => candidate.id === planId && candidate.isActive,
    );
    if (!plan) {
      Alert.alert(t("renewSubscription"), t("selectMembershipPlan"));
      return;
    }
    const now = new Date();
    const timestamp = now.toISOString();
    const endsAt = addDaysToDate(new Date(startsAt), plan.durationDays);
    const subscription: Subscription = {
      id: newId(),
      memberId: profileMember.id,
      planId: plan.id,
      startsAt,
      endsAt: endsAt.toISOString(),
      price: plan.price,
      status: "active",
      updatedAt: timestamp,
      deletedAt: null,
    };
    subscription.status = summarizeSubscription(
      subscription,
      now,
      data.settings.reminderDaysBeforeExpiry,
    ).status;
    addSubscription(subscription);
    if (initialPayment > 0) {
      addPayment({
        id: newId(),
        memberId: profileMember.id,
        subscriptionId: subscription.id,
        amount: initialPayment,
        method: "cash",
        paidAt: timestamp,
        updatedAt: timestamp,
        deletedAt: null,
      });
    }
    Alert.alert(t("renewSubscription"), t("renewalStarted"));
  }

  function openFreeze() {
    if (!currentSubscription || !summary || summary.status === "expired") {
      Alert.alert(t("freezeTitle"), t("noCurrentSubscription"));
      return;
    }
    if (summary.status === "frozen") {
      resumeMember();
      return;
    }
    setModal("freeze");
  }

  function registerManualAttendance() {
    try {
      const result = registerAttendance(
        data.attendance,
        {
          id: `attendance-${Date.now()}-${data.attendance.length}`,
          memberId: profileMember.id,
          source: "manual",
        },
        new Date(),
      );
      if (result.status === "duplicate") {
        Alert.alert(
          t("attendanceTitle"),
          t("attendanceDuplicate", {
            lastTime: formatDateTime(result.lastCheckIn.checkedInAt, true),
            nextTime: formatDateTime(result.nextAllowedAt, true),
          }),
        );
        return;
      }
      addAttendance(result.record);
      Alert.alert(
        t("attendanceTitle"),
        t("attendanceSuccess", {
          time: formatDateTime(result.record.checkedInAt, true),
        }),
      );
    } catch (error) {
      Alert.alert(
        t("attendanceTitle"),
        error instanceof Error ? error.message : t("freezeFailed"),
      );
    }
  }

  function saveNotes() {
    updateMember({ ...profileMember, notes: notesDraft.trim() });
    setNotesSaved(true);
  }

  async function openWhatsAppMessage(message: string) {
    const normalized = normalizePhone(profileMember.phone);
    if (!normalized.isValid) {
      Alert.alert(t("messageMember"), t("noPhoneWhatsApp"));
      return;
    }

    try {
      await Linking.openURL(`https://wa.me/${normalized.national}?text=${encodeURIComponent(message)}`);
    } catch (error) {
      console.error("Could not open WhatsApp for member message.", error);
      Alert.alert(t("messageMember"), t("whatsappOpenError"));
    }
  }

  function sendMemberMessage() {
    void openWhatsAppMessage(
      t("memberWhatsAppMessage", {
        name: profileMember.name,
        gymName: data.gym.name,
      }),
    );
  }

  function sendRenewalMessage() {
    if (!currentSubscription) {
      Alert.alert(t("messageMember"), t("noCurrentSubscription"));
      return;
    }

    void openWhatsAppMessage(
      t("memberRenewedWhatsAppMessage", {
        name: profileMember.name,
        gymName: data.gym.name,
        plan: currentPlan ? getPlanLabel(currentPlan.code, t) : t("planLabel"),
        expiresAt: formatDateTime(currentSubscription.endsAt),
      }),
    );
  }

  const actionItems: Array<{
    label: string;
    icon: IconName;
    color: string;
    onPress: () => void;
  }> = [
    { label: t("renewSubscription"), icon: "refresh-outline", color: colors.expiring, onPress: renewMember },
    {
      label: t("paymentTitle"),
      icon: "cash-outline",
      color: colors.balance,
      onPress: () => setModal("payment"),
    },
    {
      label: summary?.status === "frozen" ? t("resumeSubscription") : t("freezeTitle"),
      icon: summary?.status === "frozen" ? "play-outline" : "pause-outline",
      color: summary?.status === "frozen" ? colors.primary : colors.textMuted,
      onPress: openFreeze,
    },
    {
      label: t("manualAttendance"),
      icon: "checkmark-done-outline",
      color: colors.accentCool,
      onPress: registerManualAttendance,
    },
    {
      label: t("messageMember"),
      icon: "logo-whatsapp",
      color: colors.active,
      onPress: sendMemberMessage,
    },
    {
      label: t("messageRenewal"),
      icon: "logo-whatsapp",
      color: colors.active,
      onPress: sendRenewalMessage,
    },
  ];

  return (
    <SafeAreaView edges={["top", "bottom"]} style={styles.safeArea}>
      <View style={styles.screen}>
        <View style={[styles.topBar, directionStyle]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("cancel")}
            onPress={() => router.back()}
            style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}
          >
            <Ionicons
              name={direction === "rtl" ? "arrow-forward" : "arrow-back"}
              size={22}
              color={colors.text}
            />
          </Pressable>
          <Text style={styles.topTitle}>{t("profileTitle")}</Text>
          <View style={styles.headerActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("editMember")}
              onPress={() => setModal("edit")}
              style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}
            >
              <Ionicons name="create-outline" size={20} color={colors.primary} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("deleteMember")}
              onPress={openDeleteConfirmation}
              style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}
            >
              <Ionicons name="trash-outline" size={20} color={colors.expired} />
            </Pressable>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={[styles.content, contentStyle]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.identityCard}>
            <View style={[styles.identityHeader, directionStyle]}>
              <View style={[styles.avatar, { borderColor: statusColor }]}>
                <Text style={[styles.avatarText, { color: statusColor }]}>
                  {profileMember.name.trim().slice(0, 1)}
                </Text>
              </View>
              <View style={styles.identityInfo}>
                <Text style={[styles.memberName, { writingDirection: direction }]}>
                  {profileMember.name}
                </Text>
                <Text style={styles.memberNumber}>
                  {t("memberNumberLabel")}: {profileMember.memberNumber}
                </Text>
                <Text style={styles.phone}>{profileMember.phone}</Text>
              </View>
              <View style={[styles.statusBadge, { backgroundColor: `${statusColor}20` }]}>
                <Ionicons name={getStatusIcon(summary?.status ?? null)} size={14} color={statusColor} />
                <Text style={[styles.statusText, { color: statusColor }]}>{statusLabel}</Text>
              </View>
            </View>
            {remainingAmount > 0 ? (
              <View style={[styles.balanceRow, directionStyle]}>
                <Ionicons name="wallet-outline" size={16} color={colors.balance} />
                <Text style={styles.balanceText}>
                  {t("amountDue", { amount: formatMoney(remainingAmount) })}
                </Text>
              </View>
            ) : null}
          </View>

          <MembershipQrCard
            member={profileMember}
            gymName={data.gym.name}
            statusLabel={statusLabel}
            statusColor={statusColor}
            expiresAt={
              currentSubscription
                ? formatDateTime(currentSubscription.endsAt)
                : t("noCurrentSubscription")
            }
          />

          <View style={[styles.actionsGrid, directionStyle]}>
            {actionItems.map((action) => (
              <ProfileAction
                key={action.label}
                label={action.label}
                icon={action.icon}
                color={action.color}
                width={isTablet ? "23%" : "46%"}
                onPress={action.onPress}
              />
            ))}
          </View>

          <View style={styles.section}>
            <SectionTitle title={t("subscriptionDetails")} direction={direction} />
            {currentSubscription && summary ? (
              <View style={styles.subscriptionCard}>
                <View style={[styles.planHeader, directionStyle]}>
                  <Text style={styles.planName}>
                    {getPlanLabel(currentPlan?.code, t)}
                  </Text>
                  <Text style={styles.planPrice}>{formatMoney(currentSubscription.price)}</Text>
                </View>
                <DetailRow
                  label={t("startsAt")}
                  value={formatDateTime(currentSubscription.startsAt)}
                  direction={direction}
                />
                <DetailRow
                  label={t("expiresAt")}
                  value={formatDateTime(currentSubscription.endsAt)}
                  direction={direction}
                />
                <DetailRow
                  label={t("membershipStatus")}
                  value={getMemberDetail(
                    {
                      member: profileMember,
                      subscription: currentSubscription,
                      plan: currentPlan,
                      status: summary.status,
                      daysRemaining: summary.daysRemaining,
                      remainingAmount,
                      hasOutstandingBalance: remainingAmount > 0,
                    },
                    t,
                  )}
                  direction={direction}
                />
                <View style={styles.divider} />
                <Text style={[styles.subsectionTitle, { writingDirection: direction }]}>
                  {t("freezeHistory")}
                </Text>
                {freezeHistory.length > 0 ? (
                  freezeHistory.map((period) => (
                    <Text key={period.id} style={styles.historyLine}>
                      {t("freezeRange", {
                        start: formatDateTime(period.startsAt),
                        end: formatDateTime(period.endsAt),
                      })}
                      {period.reason ? ` · ${period.reason}` : ""}
                    </Text>
                  ))
                ) : (
                  <Text style={styles.mutedText}>{t("noFreezeHistory")}</Text>
                )}
              </View>
            ) : (
              <View style={styles.subscriptionCard}>
                <Text style={[styles.mutedText, { writingDirection: direction }]}>
                  {t("noCurrentSubscription")}
                </Text>
              </View>
            )}
          </View>

          <View style={styles.section}>
            <View style={[styles.tabs, directionStyle]}>
              <ProfileTabButton
                label={t("profilePayments")}
                icon="card-outline"
                selected={activeTab === "payments"}
                onPress={() => setActiveTab("payments")}
              />
              <ProfileTabButton
                label={t("profileAttendance")}
                icon="checkmark-done-outline"
                selected={activeTab === "attendance"}
                onPress={() => setActiveTab("attendance")}
              />
              <ProfileTabButton
                label={t("profileNotes")}
                icon="document-text-outline"
                selected={activeTab === "notes"}
                onPress={() => setActiveTab("notes")}
              />
            </View>

            {activeTab === "payments" ? (
              <View style={styles.tabContent}>
                {memberPayments.length > 0 ? (
                  memberPayments.map((payment) => {
                    const subscription = memberSubscriptions.find(
                      (candidate) => candidate.id === payment.subscriptionId,
                    );
                    const due = subscription
                      ? calculateRemainingAmount(subscription, data.payments)
                      : 0;
                    return (
                      <View key={payment.id} style={[styles.historyCard, directionStyle]}>
                        <View style={styles.historyIcon}>
                          <Ionicons name="cash-outline" size={18} color={colors.active} />
                        </View>
                        <View style={styles.historyInfo}>
                          <Text style={styles.historyAmount}>{formatMoney(payment.amount)}</Text>
                          <Text style={styles.historyMeta}>
                            {t(paymentMethodMessage[payment.method])} · {formatDateTime(payment.paidAt)}
                          </Text>
                        </View>
                        <Text style={[styles.paymentState, { color: due > 0 ? colors.balance : colors.active }]}>
                          {due > 0
                            ? t("amountDue", { amount: formatMoney(due) })
                            : t("fullyPaid")}
                        </Text>
                      </View>
                    );
                  })
                ) : (
                  <EmptyHistory icon="card-outline" message={t("noPayments")} />
                )}
              </View>
            ) : null}

            {activeTab === "attendance" ? (
              <View style={styles.tabContent}>
                {memberAttendance.length > 0 ? (
                  memberAttendance.map((record) => (
                    <View key={record.id} style={[styles.historyCard, directionStyle]}>
                      <View style={styles.historyIcon}>
                        <Ionicons name="checkmark-circle-outline" size={18} color={colors.active} />
                      </View>
                      <View style={styles.historyInfo}>
                        <Text style={styles.historyAmount}>
                          {formatDateTime(record.checkedInAt, true)}
                        </Text>
                        <Text style={styles.historyMeta}>{formatDateTime(record.checkedInAt)}</Text>
                      </View>
                      <Text style={styles.sourceLabel}>
                        {t(record.source === "qr" ? "attendanceSourceQr" : "attendanceSourceManual")}
                      </Text>
                    </View>
                  ))
                ) : (
                  <EmptyHistory icon="checkmark-done-outline" message={t("noMemberAttendance")} />
                )}
              </View>
            ) : null}

            {activeTab === "notes" ? (
              <View style={styles.notesCard}>
                <Text style={[styles.notesLabel, { writingDirection: direction }]}>
                  {t("notesLabel")}
                </Text>
                <TextInput
                  accessibilityLabel={t("notesLabel")}
                  value={notesDraft}
                  onChangeText={(value) => {
                    setNotesDraft(value);
                    setNotesSaved(false);
                  }}
                  placeholder={t("notesPlaceholder")}
                  placeholderTextColor={colors.textMuted}
                  multiline
                  textAlignVertical="top"
                  style={[
                    styles.notesInput,
                    { textAlign: direction === "rtl" ? "right" : "left" },
                  ]}
                />
                <View style={[styles.notesFooter, directionStyle]}>
                  {notesSaved ? (
                    <Text style={styles.savedText}>{t("notesSaved")}</Text>
                  ) : (
                    <View />
                  )}
                  <Pressable
                    accessibilityRole="button"
                    onPress={saveNotes}
                    style={({ pressed }) => [styles.saveNotesButton, pressed && styles.pressed]}
                  >
                    <Ionicons name="save-outline" size={17} color={colors.primaryText} />
                    <Text style={styles.saveNotesText}>{t("saveNotes")}</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}
          </View>
        </ScrollView>

        <MemberProfileModals
          visible={modal}
          member={profileMember}
          direction={direction}
          currency={data.gym.currency}
          paymentLimit={paymentTarget?.due ?? 0}
          t={t}
          onClose={() => setModal(null)}
          onSaveEdit={saveEdit}
          onRecordPayment={recordPayment}
          onFreeze={freezeMember}
        />
        <RenewSubscriptionModal
          visible={renewModalVisible}
          plans={data.membershipPlans.filter((plan) => plan.isActive)}
          defaultPlanId={
            currentPlan?.isActive
              ? currentPlan.id
              : data.membershipPlans.find((plan) => plan.isActive)?.id
          }
          defaultStartsAt={
            currentSubscription && Date.parse(currentSubscription.endsAt) > Date.now()
              ? currentSubscription.endsAt
              : new Date().toISOString()
          }
          currency={data.gym.currency}
          direction={direction}
          t={t}
          onClose={() => setRenewModalVisible(false)}
          onRenew={(planId, startsAt, initialPayment) => {
            completeRenewal(planId, startsAt, initialPayment);
            setRenewModalVisible(false);
          }}
        />
      </View>
    </SafeAreaView>
  );
}

function getStatusIcon(status: "active" | "expiring" | "expired" | "frozen" | null): IconName {
  switch (status) {
    case "active":
      return "checkmark-circle-outline";
    case "expiring":
      return "time-outline";
    case "expired":
      return "close-circle-outline";
    case "frozen":
      return "pause-circle-outline";
    default:
      return "help-circle-outline";
  }
}

interface ProfileActionProps {
  label: string;
  icon: IconName;
  color: string;
  width: string;
  onPress: () => void;
}

function ProfileAction({ label, icon, color, width, onPress }: ProfileActionProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionButton,
        { width },
        pressed && styles.pressed,
      ]}
    >
      <Ionicons name={icon} size={21} color={color} />
      <Text style={[styles.actionText, { color }]}>
        {label}
      </Text>
    </Pressable>
  );
}

interface SectionTitleProps {
  title: string;
  direction: "rtl" | "ltr";
}

function SectionTitle({ title, direction }: SectionTitleProps) {
  return <Text style={[styles.sectionTitle, { writingDirection: direction }]}>{title}</Text>;
}

interface DetailRowProps {
  label: string;
  value: string;
  direction: "rtl" | "ltr";
}

function DetailRow({ label, value, direction }: DetailRowProps) {
  return (
    <View style={[styles.detailRow, { direction }]}>
      <Text style={[styles.detailLabel, { writingDirection: direction }]}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

interface ProfileTabButtonProps {
  label: string;
  icon: IconName;
  selected: boolean;
  onPress: () => void;
}

function ProfileTabButton({ label, icon, selected, onPress }: ProfileTabButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.tabButton, selected && styles.tabButtonSelected]}
    >
      <Ionicons name={icon} size={17} color={selected ? colors.primary : colors.textMuted} />
      <Text style={[styles.tabText, selected && styles.tabTextSelected]}>
        {label}
      </Text>
    </Pressable>
  );
}

interface EmptyHistoryProps {
  icon: IconName;
  message: string;
}

function EmptyHistory({ icon, message }: EmptyHistoryProps) {
  return (
    <View style={styles.emptyHistory}>
      <Ionicons name={icon} size={24} color={colors.textMuted} />
      <Text style={styles.mutedText}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  screen: {
    flex: 1,
  },
  topBar: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  topTitle: {
    flex: 1,
    color: colors.text,
    fontSize: 17,
    fontWeight: "800",
    textAlign: "center",
  },
  headerActions: {
    flexDirection: "row",
    gap: spacing.xs,
  },
  headerButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
  },
  content: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.xl * 2,
    gap: spacing.lg,
  },
  identityCard: {
    padding: spacing.md,
    gap: spacing.md,
    borderRadius: radii.card,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  identityHeader: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.sm,
  },
  avatar: {
    width: 62,
    height: 62,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 31,
    borderWidth: 2,
    backgroundColor: colors.surfaceRaised,
  },
  avatarText: {
    fontSize: 24,
    fontWeight: "900",
  },
  identityInfo: {
    flex: 1,
    minWidth: 0,
    gap: spacing.xs,
  },
  memberName: {
    color: colors.text,
    fontSize: 18,
    fontFamily: fontFamilies.heading,
  },
  memberNumber: {
    color: colors.textMuted,
    fontSize: 12,
  },
  phone: {
    color: colors.textMuted,
    fontSize: 12,
    writingDirection: "ltr",
    textAlign: "left",
  },
  statusBadge: {
    flexDirection: "row",
    flexWrap: "wrap",
    maxWidth: "100%",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
  },
  statusText: {
    flexShrink: 1,
    fontSize: 10,
    fontWeight: "800",
  },
  balanceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
  },
  balanceText: {
    color: colors.balance,
    fontSize: 13,
    fontWeight: "800",
  },
  actionsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  actionButton: {
    minWidth: 0,
    minHeight: 72,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    padding: spacing.xs,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  actionText: {
    fontSize: 10,
    fontWeight: "700",
    textAlign: "center",
  },
  section: {
    gap: spacing.sm,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 17,
    fontWeight: "800",
  },
  subscriptionCard: {
    padding: spacing.md,
    gap: spacing.sm,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  planHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  planName: {
    color: colors.primary,
    fontSize: 15,
    fontWeight: "800",
  },
  planPrice: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  detailRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  detailLabel: {
    flexShrink: 1,
    color: colors.textMuted,
    fontSize: 12,
  },
  detailValue: {
    flexShrink: 1,
    color: colors.text,
    fontSize: 12,
    textAlign: "right",
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginVertical: spacing.xs,
  },
  subsectionTitle: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  historyLine: {
    color: colors.textMuted,
    fontSize: 11,
    writingDirection: "ltr",
  },
  mutedText: {
    color: colors.textMuted,
    fontSize: 12,
  },
  tabs: {
    flexDirection: "row",
    gap: spacing.xs,
    padding: spacing.xs,
    borderRadius: radii.control,
    backgroundColor: colors.surface,
  },
  tabButton: {
    flex: 1,
    minWidth: 0,
    minHeight: 42,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.control,
  },
  tabButtonSelected: {
    backgroundColor: colors.surfaceRaised,
  },
  tabText: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: "700",
    textAlign: "center",
  },
  tabTextSelected: {
    color: colors.primary,
  },
  tabContent: {
    gap: spacing.sm,
  },
  historyCard: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  historyIcon: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 18,
    backgroundColor: colors.surfaceRaised,
  },
  historyInfo: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  historyAmount: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "800",
  },
  historyMeta: {
    color: colors.textMuted,
    fontSize: 10,
  },
  paymentState: {
    maxWidth: "38%",
    fontSize: 10,
    fontWeight: "700",
    textAlign: "right",
  },
  sourceLabel: {
    color: colors.accentCool,
    fontSize: 11,
    fontWeight: "700",
  },
  emptyHistory: {
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radii.control,
    backgroundColor: colors.surface,
  },
  notesCard: {
    padding: spacing.md,
    gap: spacing.sm,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  notesLabel: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: "700",
  },
  notesInput: {
    minHeight: 140,
    color: colors.text,
    fontSize: 14,
    lineHeight: 21,
    padding: spacing.md,
    borderRadius: radii.control,
    backgroundColor: colors.surfaceRaised,
  },
  notesFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  savedText: {
    flex: 1,
    color: colors.active,
    fontSize: 11,
  },
  saveNotesButton: {
    minHeight: 42,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radii.control,
    backgroundColor: colors.primary,
  },
  saveNotesText: {
    color: colors.primaryText,
    fontSize: 12,
    fontWeight: "800",
  },
  notFound: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.lg,
  },
  notFoundText: {
    color: colors.text,
    fontSize: 16,
    textAlign: "center",
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
  },
  pressed: {
    opacity: 0.72,
  },
});
