import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/FontText";
import { Ionicons } from "@expo/vector-icons";
import { colors, radii, spacing } from "@/theme/tokens";
import { useLocale } from "@/localization/LocaleProvider";
import * as FileSystem from "expo-file-system/legacy";
import { fileLocalDataStore, QOURA_DATA_STORE_KEY } from "@/data/storage/FileLocalDataStore";

interface DataLoadErrorScreenProps {
  message: string;
  onRetry: () => void;
  onRestoreBackup: () => Promise<void>;
}

export function DataLoadErrorScreen({ message, onRetry, onRestoreBackup }: DataLoadErrorScreenProps) {
  const { direction, t } = useLocale();

  return (
    <View style={styles.container}>
      <View style={[styles.card, { direction }]}>
        <Ionicons name="warning-outline" size={48} color={colors.expired} />
        <Text style={[styles.title, { writingDirection: direction }]}>{t("dataLoadErrorTitle")}</Text>
        <Text style={[styles.message, { writingDirection: direction }]}>{message}</Text>
        <Text style={[styles.hint, { writingDirection: direction }]}>{t("dataLoadErrorHint")}</Text>
        <View style={[styles.actions, { direction }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("restoreBackup")}
            onPress={onRestoreBackup}
            style={({ pressed }) => [styles.actionButton, styles.restoreButton, pressed && styles.pressed]}
          >
            <Ionicons name="refresh-circle" size={20} color={colors.primaryText} />
            <Text style={styles.actionText}>{t("restoreBackup")}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("retry")}
            onPress={onRetry}
            style={({ pressed }) => [styles.actionButton, pressed && styles.pressed]}
          >
            <Ionicons name="refresh" size={20} color={colors.primaryText} />
            <Text style={styles.actionText}>{t("retry")}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.lg,
    backgroundColor: colors.background,
  },
  card: {
    width: "100%",
    maxWidth: 400,
    padding: spacing.xl,
    borderRadius: radii.card,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    gap: spacing.md,
  },
  title: {
    color: colors.expired,
    fontSize: 20,
    fontWeight: "800",
    textAlign: "center",
  },
  message: {
    color: colors.text,
    fontSize: 14,
    textAlign: "center",
    lineHeight: 21,
  },
  hint: {
    color: colors.textMuted,
    fontSize: 12,
    textAlign: "center",
    marginTop: spacing.xs,
  },
  actions: {
    flexDirection: "row",
    gap: spacing.md,
    marginTop: spacing.md,
    width: "100%",
  },
  actionButton: {
    flex: 1,
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    borderRadius: radii.control,
    backgroundColor: colors.primary,
  },
  restoreButton: {
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
  },
  actionText: {
    color: colors.primaryText,
    fontSize: 14,
    fontWeight: "700",
  },
  pressed: {
    opacity: 0.72,
  },
});