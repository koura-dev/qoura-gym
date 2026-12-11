import { Ionicons } from "@expo/vector-icons";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/FontText";
import { ModalKeyboardView } from "@/components/ModalKeyboardView";
import { useLocale } from "@/localization/LocaleProvider";
import { colors, fontFamilies, radii, spacing } from "@/theme/tokens";

export interface CustomDialogButton {
  text: string;
  onPress?: () => void;
  style?: "default" | "cancel" | "destructive";
}

interface CustomDialogProps {
  visible: boolean;
  title: string;
  message: string;
  icon?: React.ComponentProps<typeof Ionicons>["name"];
  buttons?: CustomDialogButton[];
  onDismiss: () => void;
}

export function CustomDialog({
  visible,
  title,
  message,
  icon = "information-circle-outline",
  buttons = [{ text: "حسناً", style: "default" }],
  onDismiss,
}: CustomDialogProps) {
  const { direction } = useLocale();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onDismiss}
      statusBarTranslucent
    >
      <ModalKeyboardView style={styles.overlay}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="إغلاق"
          onPress={onDismiss}
          style={StyleSheet.absoluteFill}
        />
        <View style={[styles.card, { direction }]}>
          <View style={styles.iconContainer}>
            <Ionicons name={icon} size={28} color={colors.primary} />
          </View>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>{message}</Text>
          <View style={styles.actions}>
            {buttons.map((btn, index) => {
              const isCancel = btn.style === "cancel";
              const isDestructive = btn.style === "destructive";
              return (
                <Pressable
                  key={index}
                  accessibilityRole="button"
                  onPress={() => {
                    btn.onPress?.();
                    onDismiss();
                  }}
                  style={({ pressed }) => [
                    styles.button,
                    isCancel && styles.cancelButton,
                    isDestructive && styles.destructiveButton,
                    !isCancel && !isDestructive && styles.primaryButton,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.buttonText,
                      isCancel && styles.cancelButtonText,
                      isDestructive && styles.destructiveButtonText,
                      !isCancel && !isDestructive && styles.primaryButtonText,
                    ]}
                  >
                    {btn.text}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </ModalKeyboardView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.lg,
    backgroundColor: "rgba(0, 0, 0, 0.75)",
  },
  card: {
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
  iconContainer: {
    width: 58,
    height: 58,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceRaised,
    marginBottom: spacing.xs,
  },
  title: {
    color: colors.text,
    fontSize: 20,
    fontFamily: fontFamilies.heading,
    textAlign: "center",
  },
  message: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 22,
    textAlign: "center",
    marginBottom: spacing.sm,
  },
  actions: {
    width: "100%",
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  button: {
    flex: 1,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    borderRadius: radii.control,
  },
  buttonText: {
    color: colors.text,
    fontFamily: fontFamilies.bold,
    fontSize: 14,
  },
  primaryButton: {
    backgroundColor: colors.primary,
  },
  primaryButtonText: {
    color: colors.primaryText,
    fontFamily: fontFamilies.bold,
    fontSize: 14,
  },
  cancelButton: {
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cancelButtonText: {
    color: colors.text,
    fontFamily: fontFamilies.bold,
    fontSize: 14,
  },
  destructiveButton: {
    backgroundColor: "#3A2028",
    borderWidth: 1,
    borderColor: colors.expired,
  },
  destructiveButtonText: {
    color: colors.expired,
    fontFamily: fontFamilies.bold,
    fontSize: 14,
  },
  pressed: {
    opacity: 0.76,
  },
});
