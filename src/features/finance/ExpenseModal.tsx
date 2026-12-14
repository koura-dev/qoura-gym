import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Text, TextInput } from "@/components/FontText";
import { ModalKeyboardView } from "@/components/ModalKeyboardView";
import type { Expense } from "@/domain/models";
import { toLatinDigits } from "@/localization/formatNumbers";
import { useLocale } from "@/localization/LocaleProvider";
import { colors, radii, spacing } from "@/theme/tokens";

type ExpenseError =
  | "expenseTitleRequired"
  | "expenseAmountInvalid"
  | "expenseDateInvalid";

interface ExpenseModalProps {
  visible: boolean;
  expense: Expense | null;
  onClose: () => void;
  onSave: (
    title: string,
    amount: number,
    category: string,
    occurredAt: string,
    note: string,
  ) => ExpenseError | null;
}

function localDate(value?: string): string {
  const date = value ? new Date(value) : new Date();
  if (!Number.isFinite(date.getTime())) {
    return new Date().toISOString().slice(0, 10);
  }
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

export function ExpenseModal({ visible, expense, onClose, onSave }: ExpenseModalProps) {
  const { direction, t } = useLocale();
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("");
  const [date, setDate] = useState(localDate());
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (visible) {
      setTitle(expense?.title ?? "");
      setAmount(expense ? String(expense.amount) : "");
      setCategory(expense?.category ?? "");
      setDate(localDate(expense?.occurredAt));
      setNote(expense?.note ?? "");
      setError("");
    }
  }, [expense, visible]);

  function submit() {
    const trimmedTitle = title.trim();
    const trimmedCategory = category.trim();
    if (!trimmedTitle) {
      setError(t("expenseTitleRequired"));
      return;
    }
    const amountValue = toLatinDigits(amount.trim());
    if (!/^\d+(?:\.\d{1,2})?$/.test(amountValue) || Number(amountValue) <= 0) {
      setError(t("expenseAmountInvalid"));
      return;
    }
    const normalizedDate = toLatinDigits(date.trim());
    const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(normalizedDate)
      ? new Date(`${normalizedDate}T12:00:00`)
      : new Date(Number.NaN);
    if (
      !Number.isFinite(parsedDate.getTime()) ||
      parsedDate.toISOString().slice(0, 10) !== normalizedDate
    ) {
      setError(t("expenseDateInvalid"));
      return;
    }

    const result = onSave(
      trimmedTitle,
      Number(amountValue),
      trimmedCategory || trimmedTitle,
      parsedDate.toISOString(),
      note.trim(),
    );
    if (result) {
      setError(t(result));
      return;
    }
    onClose();
  }

  const titleFieldLabel = expense ? t("editExpense") : t("expenseTitle");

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
            <Text style={styles.headerTitle}>{titleFieldLabel}</Text>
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
            <Field label={t("expenseTitle")}>
              <TextInput
                accessibilityLabel={t("expenseTitle")}
                value={title}
                onChangeText={setTitle}
                placeholder={t("expenseTitle")}
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { textAlign: direction === "rtl" ? "right" : "left" }]}
              />
            </Field>
            <Field label={t("expenseAmount")}>
              <TextInput
                accessibilityLabel={t("expenseAmount")}
                value={amount}
                onChangeText={setAmount}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, styles.ltrInput]}
              />
            </Field>
            <Field label={t("expenseCategory")}>
              <TextInput
                accessibilityLabel={t("expenseCategory")}
                value={category}
                onChangeText={setCategory}
                placeholder={t("expenseCategory")}
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { textAlign: direction === "rtl" ? "right" : "left" }]}
              />
            </Field>
            <Field label={t("expenseDate")}>
              <TextInput
                accessibilityLabel={t("expenseDate")}
                value={date}
                onChangeText={setDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, styles.ltrInput]}
              />
            </Field>
            <Field label={t("expenseNotes")}>
              <TextInput
                accessibilityLabel={t("expenseNotes")}
                value={note}
                onChangeText={setNote}
                placeholder={t("expenseNotes")}
                placeholderTextColor={colors.textMuted}
                multiline
                style={[styles.input, styles.notesInput, { textAlign: direction === "rtl" ? "right" : "left" }]}
              />
            </Field>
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
              <Ionicons name="save-outline" size={17} color={colors.primaryText} />
              <Text style={styles.saveText}>{t("saveExpense")}</Text>
            </Pressable>
          </View>
        </View>
      </ModalKeyboardView>
    </Modal>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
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
    maxHeight: "90%",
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
  headerTitle: {
    color: colors.text,
    fontSize: 19,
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
  field: {
    gap: spacing.xs,
    marginBottom: spacing.sm,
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
  notesInput: {
    minHeight: 82,
    paddingTop: spacing.md,
    textAlignVertical: "top",
  },
  error: {
    color: colors.expired,
    fontSize: 12,
  },
  footer: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.xs,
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
  save: {
    flex: 1.4,
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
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
