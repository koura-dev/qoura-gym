import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Text, TextInput } from "@/components/FontText";
import { ModalKeyboardView } from "@/components/ModalKeyboardView";
import { dateInputValue, parseDateInput } from "@/domain/dateInput";
import type { MembershipPlan } from "@/domain/models";
import { getPlanLabel, type Translate } from "@/features/members/memberList";
import { formatNumber, toLatinDigits } from "@/localization/formatNumbers";
import { colors, radii, spacing } from "@/theme/tokens";

interface RenewSubscriptionModalProps {
  visible: boolean;
  plans: MembershipPlan[];
  defaultPlanId?: string;
  defaultStartsAt: string;
  currency: string;
  direction: "rtl" | "ltr";
  t: Translate;
  onClose: () => void;
  onRenew: (planId: string, startsAt: string, initialPayment: number) => void;
}

export function RenewSubscriptionModal({
  visible,
  plans,
  defaultPlanId,
  defaultStartsAt,
  currency,
  direction,
  t,
  onClose,
  onRenew,
}: RenewSubscriptionModalProps) {
  const [planId, setPlanId] = useState(defaultPlanId ?? "");
  const [startDateText, setStartDateText] = useState("");
  const [paidText, setPaidText] = useState("0");
  const [error, setError] = useState("");

  const selectedPlan = useMemo(
    () => plans.find((plan) => plan.id === planId) ?? null,
    [planId, plans],
  );
  const paidAmount = Number(toLatinDigits(paidText.trim()));
  const remaining = selectedPlan
    ? Math.max(0, selectedPlan.price - (Number.isFinite(paidAmount) ? paidAmount : 0))
    : 0;

  useEffect(() => {
    if (!visible) return;
    setPlanId(
      defaultPlanId && plans.some((plan) => plan.id === defaultPlanId)
        ? defaultPlanId
        : plans[0]?.id ?? "",
    );
    const defaultDate = new Date(defaultStartsAt);
    setStartDateText(
      Number.isFinite(defaultDate.getTime())
        ? dateInputValue(defaultDate)
        : dateInputValue(new Date()),
    );
    setPaidText("0");
    setError("");
  }, [defaultPlanId, defaultStartsAt, plans, visible]);

  function submit() {
    if (!selectedPlan) {
      setError(t("selectMembershipPlan"));
      return;
    }
    const parsedDate = parseDateInput(toLatinDigits(startDateText.trim()));
    if (!parsedDate) {
      setError(t("invalidStartDate"));
      return;
    }
    const normalizedPaid = toLatinDigits(paidText.trim());
    const amount = Number(normalizedPaid);
    if (
      !/^\d+(?:\.\d{1,2})?$/.test(normalizedPaid) ||
      !Number.isFinite(amount) ||
      amount < 0 ||
      amount > selectedPlan.price
    ) {
      setError(t("invalidPaymentAmount"));
      return;
    }
    onRenew(selectedPlan.id, parsedDate.toISOString(), amount);
    onClose();
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <ModalKeyboardView style={styles.overlay}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("cancel")}
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <View style={[styles.sheet, { direction }]}>
          <View style={styles.header}>
            <Text style={styles.title}>{t("renewSubscription")}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("cancel")}
              onPress={onClose}
              hitSlop={10}
              style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
            >
              <Ionicons name="close" size={20} color={colors.textMuted} />
            </Pressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.label}>{t("membershipPlanLabel")}</Text>
            <View style={styles.planList}>
              {plans.map((plan) => {
                const selected = plan.id === planId;
                return (
                  <Pressable
                    key={plan.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => setPlanId(plan.id)}
                    style={[styles.planOption, selected && styles.planSelected]}
                  >
                    <Text style={[styles.planName, selected && styles.planNameSelected]}>
                      {getPlanLabel(plan.code, t)}
                    </Text>
                    <Text style={[styles.planPrice, selected && styles.planNameSelected]}>
                      {formatNumber(plan.durationDays)} · {formatNumber(plan.price)} {currency}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.label}>{t("startsAt")}</Text>
            <TextInput
              accessibilityLabel={t("startsAt")}
              value={startDateText}
              onChangeText={(value) => setStartDateText(toLatinDigits(value))}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.textMuted}
              keyboardType="numbers-and-punctuation"
              style={[styles.input, styles.ltrInput]}
            />
            <Text style={styles.label}>{t("initialPayment")}</Text>
            <TextInput
              accessibilityLabel={t("initialPayment")}
              value={paidText}
              onChangeText={(value) => setPaidText(toLatinDigits(value))}
              keyboardType="decimal-pad"
              style={[styles.input, styles.ltrInput]}
            />
            <Text style={styles.balance}>
              {t("amountDue", { amount: `${formatNumber(remaining)} ${currency}` })}
            </Text>
            {error ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {error}
              </Text>
            ) : null}
          </ScrollView>
          <View style={styles.footer}>
            <Pressable
              accessibilityRole="button"
              onPress={onClose}
              style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}
            >
              <Text style={styles.cancelText}>{t("cancel")}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={submit}
              style={({ pressed }) => [styles.save, pressed && styles.pressed]}
            >
              <Text style={styles.saveText}>{t("confirmAction")}</Text>
            </Pressable>
          </View>
        </View>
      </ModalKeyboardView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,0.68)",
  },
  sheet: {
    width: "100%",
    maxWidth: 620,
    alignSelf: "center",
    maxHeight: "88%",
    padding: spacing.md,
    paddingBottom: spacing.lg,
    gap: spacing.sm,
    borderTopLeftRadius: radii.card,
    borderTopRightRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  title: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "800",
  },
  closeButton: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceRaised,
  },
  label: {
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: "700",
  },
  planList: {
    gap: spacing.xs,
  },
  planOption: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  planSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.surfaceRaised,
  },
  planName: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  planNameSelected: {
    color: colors.primary,
  },
  planPrice: {
    color: colors.textMuted,
    fontSize: 11,
    writingDirection: "ltr",
  },
  input: {
    minHeight: 46,
    paddingHorizontal: spacing.md,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 14,
  },
  ltrInput: {
    writingDirection: "ltr",
    textAlign: "left",
  },
  balance: {
    marginTop: spacing.sm,
    color: colors.balance,
    fontSize: 13,
    fontWeight: "700",
  },
  error: {
    marginTop: spacing.sm,
    color: colors.expired,
    fontSize: 12,
  },
  footer: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  cancel: {
    flex: 1,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.control,
    backgroundColor: colors.surfaceRaised,
  },
  cancelText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  save: {
    flex: 1,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.control,
    backgroundColor: colors.primary,
  },
  saveText: {
    color: colors.primaryText,
    fontSize: 13,
    fontWeight: "800",
  },
  pressed: {
    opacity: 0.72,
  },
});
