import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Text, TextInput } from "@/components/FontText";
import { ModalKeyboardView } from "@/components/ModalKeyboardView";
import type { Member, MembershipPlan } from "@/domain/models";
import { dateInputValue, parseDateInput } from "@/domain/dateInput";
import { formatNumber, toLatinDigits } from "@/localization/formatNumbers";
import { getPlanLabel, type Translate } from "@/features/members/memberList";
import { colors, radii, spacing } from "@/theme/tokens";

type AddMemberErrorKey =
  | "memberNameRequired"
  | "memberPhoneRequired"
  | "duplicatePhone"
  | "selectMembershipPlan"
  | "invalidPaymentAmount"
  | "invalidStartDate";

interface AddMemberModalProps {
  visible: boolean;
  requestedName: string;
  plans: MembershipPlan[];
  members: Member[];
  currency: string;
  direction: "rtl" | "ltr";
  t: Translate;
  onClose: () => void;
  onCreate: (
    name: string,
    phone: string,
    planId: string,
    startsAt: string,
    initialPayment: number,
  ) => AddMemberErrorKey | null;
}

export function AddMemberModal({
  visible,
  requestedName,
  plans,
  members,
  currency,
  direction,
  t,
  onClose,
  onCreate,
}: AddMemberModalProps) {
  const [name, setName] = useState(requestedName);
  const [phone, setPhone] = useState("");
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [startsAt, setStartsAt] = useState(dateInputValue(new Date()));
  const [initialPayment, setInitialPayment] = useState("0");
  const [error, setError] = useState("");

  useEffect(() => {
    if (visible) {
      setName(requestedName);
      setPhone("");
      setSelectedPlanId(plans[0]?.id ?? "");
      setStartsAt(dateInputValue(new Date()));
      setInitialPayment("0");
      setError("");
    }
  }, [plans, requestedName, visible]);

  function submit() {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError(t("memberNameRequired"));
      return;
    }

    const digits = toLatinDigits(phone).replace(/[^\d]/g, "");
    const normalizedPhone = digits.startsWith("00") ? digits.slice(2) : digits;
    if (!/^[1-9]\d{6,14}$/.test(normalizedPhone)) {
      setError(t("memberPhoneRequired"));
      return;
    }
    if (!selectedPlanId || !plans.some((plan) => plan.id === selectedPlanId)) {
      setError(t("selectMembershipPlan"));
      return;
    }
    const selectedPlan = plans.find((plan) => plan.id === selectedPlanId);
    const startDate = parseDateInput(toLatinDigits(startsAt.trim()));
    const parsedInitialPayment = Number(toLatinDigits(initialPayment.trim()));
    if (!startDate) {
      setError(t("invalidStartDate"));
      return;
    }
    if (
      !selectedPlan ||
      !/^\d+(?:\.\d{1,2})?$/.test(toLatinDigits(initialPayment.trim())) ||
      !Number.isFinite(parsedInitialPayment) ||
      parsedInitialPayment < 0 ||
      parsedInitialPayment > selectedPlan.price
    ) {
      setError(t("invalidPaymentAmount"));
      return;
    }

    const duplicatePhone = members.some((member) => {
      const currentDigits = toLatinDigits(member.phone).replace(/[^\d]/g, "");
      const currentNormalized = currentDigits.startsWith("00")
        ? currentDigits.slice(2)
        : currentDigits;
      return currentNormalized === normalizedPhone;
    });
    if (duplicatePhone) {
      setError(t("duplicatePhone"));
      return;
    }

    const createError = onCreate(
      trimmedName,
      `+${normalizedPhone}`,
      selectedPlanId,
      startDate.toISOString(),
      parsedInitialPayment,
    );
    if (createError) {
      setError(t(createError));
      return;
    }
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
          <View style={styles.sheetHeader}>
            <Text style={[styles.title, { writingDirection: direction }]}>
              {t("createMemberTitle")}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("cancel")}
              onPress={onClose}
              hitSlop={10}
              style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
            >
              <Ionicons name="close" size={21} color={colors.textMuted} />
            </Pressable>
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.fieldLabel}>{t("memberNameLabel")}</Text>
            <TextInput
              accessibilityLabel={t("memberNameLabel")}
              value={name}
              onChangeText={setName}
              placeholder={t("memberNamePlaceholder")}
              placeholderTextColor={colors.textMuted}
              autoCapitalize="words"
              style={[styles.input, { textAlign: direction === "rtl" ? "right" : "left" }]}
            />

            <Text style={styles.fieldLabel}>{t("memberPhoneLabel")}</Text>
            <TextInput
              accessibilityLabel={t("memberPhoneLabel")}
              value={phone}
              onChangeText={setPhone}
              placeholder={t("memberPhonePlaceholder")}
              placeholderTextColor={colors.textMuted}
              keyboardType="phone-pad"
              textContentType="telephoneNumber"
              style={[styles.input, styles.phoneInput]}
            />

            <Text style={styles.fieldLabel}>{t("membershipPlanLabel")}</Text>
            {plans.length > 0 ? (
              <View style={styles.planList}>
                {plans.map((plan) => {
                  const selected = selectedPlanId === plan.id;
                  return (
                    <Pressable
                      key={plan.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => setSelectedPlanId(plan.id)}
                      style={[
                        styles.planOption,
                        selected && styles.planOptionSelected,
                      ]}
                    >
                      <Text
                        style={[
                          styles.planName,
                          selected && styles.planNameSelected,
                        ]}
                      >
                        {getPlanLabel(plan.code, t)}
                      </Text>
                      <Text
                        style={[
                          styles.planPrice,
                          selected && styles.planNameSelected,
                        ]}
                      >
                        {formatNumber(plan.durationDays)} · {formatNumber(plan.price)} {currency}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <Text style={styles.errorText}>{t("selectMembershipPlan")}</Text>
            )}

            <Text style={styles.fieldLabel}>{t("startsAt")}</Text>
            <TextInput
              accessibilityLabel={t("startsAt")}
              value={startsAt}
              onChangeText={(value) => setStartsAt(toLatinDigits(value))}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.textMuted}
              keyboardType="numbers-and-punctuation"
              style={[styles.input, styles.phoneInput]}
            />

            <Text style={styles.fieldLabel}>{t("initialPayment")}</Text>
            <TextInput
              accessibilityLabel={t("initialPayment")}
              value={initialPayment}
              onChangeText={(value) => setInitialPayment(toLatinDigits(value))}
              keyboardType="decimal-pad"
              style={[styles.input, styles.phoneInput]}
            />
            {plans.find((plan) => plan.id === selectedPlanId) ? (
              <Text style={styles.remainingHint}>
                {t("amountDue", {
                  amount: `${formatNumber(
                    Math.max(
                      0,
                      (plans.find((plan) => plan.id === selectedPlanId)?.price ?? 0) -
                        (Number(toLatinDigits(initialPayment)) || 0),
                    ),
                  )} ${currency}`,
                })}
              </Text>
            ) : null}

            {error ? (
              <Text accessibilityRole="alert" style={styles.errorText}>
                {error}
              </Text>
            ) : null}
          </ScrollView>

          <View style={styles.footer}>
            <Pressable
              accessibilityRole="button"
              onPress={onClose}
              style={({ pressed }) => [styles.cancelButton, pressed && styles.pressed]}
            >
              <Text style={styles.cancelText}>{t("cancel")}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={submit}
              style={({ pressed }) => [styles.saveButton, pressed && styles.pressed]}
            >
              <Ionicons name="person-add-outline" size={17} color={colors.primaryText} />
              <Text style={styles.saveText}>{t("saveMember")}</Text>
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
    backgroundColor: colors.background,
    borderTopLeftRadius: radii.card,
    borderTopRightRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
    gap: spacing.sm,
  },
  sheetHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.xs,
  },
  title: {
    color: colors.text,
    fontSize: 20,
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
  fieldLabel: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: "700",
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.control,
    backgroundColor: colors.surface,
    color: colors.text,
    paddingHorizontal: spacing.md,
    fontSize: 15,
  },
  phoneInput: {
    writingDirection: "ltr",
    textAlign: "left",
  },
  planList: {
    gap: spacing.sm,
  },
  planOption: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.control,
    backgroundColor: colors.surface,
  },
  planOptionSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.surfaceRaised,
  },
  planName: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700",
  },
  planNameSelected: {
    color: colors.primary,
  },
  planPrice: {
    color: colors.textMuted,
    fontSize: 12,
    writingDirection: "ltr",
  },
  errorText: {
    color: colors.expired,
    fontSize: 12,
    marginTop: spacing.sm,
  },
  remainingHint: {
    color: colors.balance,
    fontSize: 12,
    marginTop: spacing.xs,
  },
  welcomeOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  welcomeLabel: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  footer: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  cancelButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: radii.control,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceRaised,
  },
  cancelText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700",
  },
  saveButton: {
    flex: 1.4,
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    borderRadius: radii.control,
    backgroundColor: colors.primary,
  },
  saveText: {
    color: colors.primaryText,
    fontSize: 14,
    fontWeight: "800",
  },
  pressed: {
    opacity: 0.72,
  },
});
