import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { Text, TextInput } from "@/components/FontText";
import { ModalKeyboardView } from "@/components/ModalKeyboardView";
import type { MembershipPlan } from "@/domain/models";
import { toLatinDigits } from "@/localization/formatNumbers";
import { useLocale } from "@/localization/LocaleProvider";
import { colors, radii, spacing } from "@/theme/tokens";

interface MembershipPlanModalProps {
  visible: boolean;
  plan: MembershipPlan | null;
  onClose: () => void;
  onSave: (name: string, durationDays: number, price: number) => void;
}

export function MembershipPlanModal({
  visible,
  plan,
  onClose,
  onSave,
}: MembershipPlanModalProps) {
  const { direction, t } = useLocale();
  const [name, setName] = useState("");
  const [duration, setDuration] = useState("");
  const [price, setPrice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (visible) {
      setName(plan?.name ?? "");
      setDuration(plan ? String(plan.durationDays) : "");
      setPrice(plan ? String(plan.price) : "");
      setError("");
    }
  }, [plan, visible]);

  function submit() {
    const trimmedName = name.trim();
    const normalizedDuration = toLatinDigits(duration.trim());
    const normalizedPrice = toLatinDigits(price.trim());
    const durationDays = Number(normalizedDuration);
    const amount = Number(normalizedPrice);
    if (
      !trimmedName ||
      !/^\d+$/.test(normalizedDuration) ||
      !Number.isInteger(durationDays) ||
      durationDays < 1 ||
      !/^\d+(?:\.\d{1,2})?$/.test(normalizedPrice) ||
      amount < 0
    ) {
      setError(t("planRequired"));
      return;
    }
    onSave(trimmedName, durationDays, amount);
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
            <Text style={styles.title}>
              {plan ? t("editPlan") : t("addPlan")}
            </Text>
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
          <Text style={styles.label}>{t("planName")}</Text>
          <TextInput
            accessibilityLabel={t("planName")}
            value={name}
            onChangeText={setName}
            placeholder={t("planName")}
            placeholderTextColor={colors.textMuted}
            style={[styles.input, { textAlign: direction === "rtl" ? "right" : "left" }]}
          />
          <Text style={styles.label}>{t("planDuration")}</Text>
          <TextInput
            accessibilityLabel={t("planDuration")}
            value={duration}
            onChangeText={setDuration}
            keyboardType="number-pad"
            style={[styles.input, styles.ltrInput]}
          />
          <Text style={styles.label}>{t("planPrice")}</Text>
          <TextInput
            accessibilityLabel={t("planPrice")}
            value={price}
            onChangeText={setPrice}
            keyboardType="decimal-pad"
            style={[styles.input, styles.ltrInput]}
          />
          {error ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
          ) : null}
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
    marginBottom: spacing.xs,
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
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: "700",
  },
  input: {
    minHeight: 46,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.control,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 14,
  },
  ltrInput: {
    writingDirection: "ltr",
    textAlign: "left",
  },
  error: {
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
