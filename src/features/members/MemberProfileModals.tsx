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
import type { Member, PaymentMethod } from "@/domain/models";
import { addDaysToDate, dateInputValue, parseDateInput } from "@/domain/dateInput";
import { formatNumber, toLatinDigits } from "@/localization/formatNumbers";
import type { Translate } from "@/features/members/memberList";
import { colors, radii, spacing } from "@/theme/tokens";

export type ProfileModalKind = "edit" | "payment" | "freeze" | null;
export type ProfileModalError =
  | "memberNameRequired"
  | "memberPhoneRequired"
  | "duplicatePhone"
  | "invalidPaymentAmount"
  | "noDuePayments"
  | "invalidFreezeDays"
  | "invalidFreezeDates"
  | "freezeConflict"
  | "noCurrentSubscription"
  | "freezeFailed";

interface MemberProfileModalsProps {
  visible: ProfileModalKind;
  member: Member;
  direction: "rtl" | "ltr";
  currency: string;
  paymentLimit: number;
  t: Translate;
  onClose: () => void;
  onSaveEdit: (name: string, phone: string) => ProfileModalError | null;
  onRecordPayment: (amount: number, method: PaymentMethod) => ProfileModalError | null;
  onFreeze: (startsAt: string, endsAt: string, reason: string) => ProfileModalError | null;
}

const paymentMethods: PaymentMethod[] = ["cash", "card", "transfer", "other"];
const paymentMethodLabel: Record<PaymentMethod, Parameters<Translate>[0]> = {
  cash: "paymentMethodCash",
  card: "paymentMethodCard",
  transfer: "paymentMethodTransfer",
  other: "paymentMethodOther",
};

export function MemberProfileModals({
  visible,
  member,
  direction,
  currency,
  paymentLimit,
  t,
  onClose,
  onSaveEdit,
  onRecordPayment,
  onFreeze,
}: MemberProfileModalsProps) {
  const [name, setName] = useState(member.name);
  const [phone, setPhone] = useState(member.phone);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [freezeStartsAt, setFreezeStartsAt] = useState(dateInputValue(new Date()));
  const [freezeEndsAt, setFreezeEndsAt] = useState(
    dateInputValue(addDaysToDate(new Date(), 7)),
  );
  const [freezeReason, setFreezeReason] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (visible) {
      setName(member.name);
      setPhone(member.phone);
      setAmount("");
      setMethod("cash");
      const freezeStart = new Date();
      setFreezeStartsAt(dateInputValue(freezeStart));
      setFreezeEndsAt(dateInputValue(addDaysToDate(freezeStart, 7)));
      setFreezeReason("");
      setError("");
    }
  }, [member, visible]);

  function submit() {
    if (visible === "edit") {
      const trimmedName = name.trim();
      const digits = toLatinDigits(phone).replace(/[^\d]/g, "");
      const normalized = digits.startsWith("00") ? digits.slice(2) : digits;
      if (!trimmedName) {
        setError(t("memberNameRequired"));
        return;
      }
      if (!/^[1-9]\d{6,14}$/.test(normalized)) {
        setError(t("memberPhoneRequired"));
        return;
      }
      const result = onSaveEdit(trimmedName, `+${normalized}`);
      if (result) {
        setError(t(result));
        return;
      }
      onClose();
      return;
    }

    if (visible === "payment") {
      const normalized = toLatinDigits(amount.trim());
      if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) {
        setError(t("invalidPaymentAmount"));
        return;
      }
      const parsedAmount = Number(normalized);
      if (parsedAmount <= 0 || parsedAmount > paymentLimit) {
        setError(t(paymentLimit > 0 ? "invalidPaymentAmount" : "noDuePayments"));
        return;
      }
      const result = onRecordPayment(parsedAmount, method);
      if (result) {
        setError(t(result));
        return;
      }
      onClose();
      return;
    }

    if (visible === "freeze") {
      const startDate = parseDateInput(toLatinDigits(freezeStartsAt.trim()));
      const endDate = parseDateInput(toLatinDigits(freezeEndsAt.trim()));
      if (
        !startDate ||
        !endDate ||
        endDate.getTime() <= startDate.getTime() ||
        startDate.getTime() > Date.now()
      ) {
        setError(t("invalidFreezeDates"));
        return;
      }
      const result = onFreeze(
        startDate.toISOString(),
        endDate.toISOString(),
        freezeReason.trim(),
      );
      if (result) {
        setError(t(result));
        return;
      }
      onClose();
    }
  }

  const title =
    visible === "edit"
      ? t("editMember")
      : visible === "payment"
        ? t("paymentTitle")
        : t("freezeTitle");

  return (
    <Modal
      visible={visible !== null}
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
            <Text style={[styles.title, { writingDirection: direction }]}>{title}</Text>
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

          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {visible === "edit" ? (
              <>
                <Text style={styles.fieldLabel}>{t("memberNameLabel")}</Text>
                <TextInput
                  accessibilityLabel={t("memberNameLabel")}
                  value={name}
                  onChangeText={setName}
                  placeholder={t("memberNamePlaceholder")}
                  placeholderTextColor={colors.textMuted}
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
                  style={[styles.input, styles.phoneInput]}
                />
              </>
            ) : null}

            {visible === "payment" ? (
              <>
                <Text style={styles.fieldLabel}>{t("paymentAmountLabel")}</Text>
                <TextInput
                  accessibilityLabel={t("paymentAmountLabel")}
                  value={amount}
                  onChangeText={setAmount}
                  placeholder={`${formatNumber(paymentLimit)} ${currency}`}
                  placeholderTextColor={colors.textMuted}
                  keyboardType="decimal-pad"
                  style={[styles.input, styles.phoneInput]}
                />
                <Text style={styles.fieldLabel}>{t("paymentMethodLabel")}</Text>
                <View style={styles.optionList}>
                  {paymentMethods.map((candidate) => (
                    <Pressable
                      key={candidate}
                      accessibilityRole="button"
                      accessibilityState={{ selected: method === candidate }}
                      onPress={() => setMethod(candidate)}
                      style={[
                        styles.option,
                        method === candidate && styles.optionSelected,
                      ]}
                    >
                      <Text
                        style={[
                          styles.optionText,
                          method === candidate && styles.optionTextSelected,
                        ]}
                      >
                        {t(paymentMethodLabel[candidate])}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={styles.hint}>
                  {t("amountDue", {
                    amount: `${formatNumber(paymentLimit)} ${currency}`,
                  })}
                </Text>
              </>
            ) : null}

            {visible === "freeze" ? (
              <>
                <Text style={styles.fieldLabel}>{t("freezeStartsAt")}</Text>
                <TextInput
                  accessibilityLabel={t("freezeStartsAt")}
                  value={freezeStartsAt}
                  onChangeText={(value) => setFreezeStartsAt(toLatinDigits(value))}
                  placeholder="YYYY-MM-DD"
                  keyboardType="numbers-and-punctuation"
                  style={[styles.input, styles.phoneInput]}
                />
                <Text style={styles.fieldLabel}>{t("freezeEndsAt")}</Text>
                <TextInput
                  accessibilityLabel={t("freezeEndsAt")}
                  value={freezeEndsAt}
                  onChangeText={(value) => setFreezeEndsAt(toLatinDigits(value))}
                  placeholder="YYYY-MM-DD"
                  keyboardType="numbers-and-punctuation"
                  style={[styles.input, styles.phoneInput]}
                />
                <Text style={styles.fieldLabel}>{t("freezeReasonLabel")}</Text>
                <TextInput
                  accessibilityLabel={t("freezeReasonLabel")}
                  value={freezeReason}
                  onChangeText={setFreezeReason}
                  placeholder={t("freezeReasonPlaceholder")}
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, { textAlign: direction === "rtl" ? "right" : "left" }]}
                />
              </>
            ) : null}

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
              style={({ pressed }) => [styles.confirm, pressed && styles.pressed]}
            >
              <Text style={styles.confirmText}>{t("confirmAction")}</Text>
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
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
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
    textAlign: "left",
    writingDirection: "ltr",
  },
  optionList: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  option: {
    minHeight: 40,
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  optionSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.surfaceRaised,
  },
  optionText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: "700",
  },
  optionTextSelected: {
    color: colors.primary,
  },
  hint: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: spacing.sm,
  },
  error: {
    color: colors.expired,
    fontSize: 12,
    marginTop: spacing.sm,
  },
  footer: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  cancel: {
    flex: 1,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.control,
    backgroundColor: colors.surfaceRaised,
  },
  cancelText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700",
  },
  confirm: {
    flex: 1.4,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.control,
    backgroundColor: colors.primary,
  },
  confirmText: {
    color: colors.primaryText,
    fontSize: 14,
    fontWeight: "800",
  },
  pressed: {
    opacity: 0.72,
  },
});
