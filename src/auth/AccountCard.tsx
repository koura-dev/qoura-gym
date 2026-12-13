import { Alert, Pressable, StyleSheet, View } from "react-native";
import { useAuth } from "@/auth/AuthProvider";
import { Text } from "@/components/FontText";
import { useGymData } from "@/data/GymDataProvider";
import { useLocale } from "@/localization/LocaleProvider";
import { colors, radii, spacing } from "@/theme/tokens";

export function AccountCard() {
  const { account, signOut, deleteAccount } = useAuth();
  const { syncStatus, syncNow } = useGymData();
  const { direction, t } = useLocale();
  if (!account) return null;

  const statusKey =
    syncStatus === "syncing" ? "syncRunning" : syncStatus === "error" ? "syncFailed" : "syncReady";

  function confirmSignOut() {
    Alert.alert(t("signOut"), t("confirmSignOut"), [
      { text: t("cancel"), style: "cancel" },
      { text: t("signOut"), onPress: () => void signOut() },
    ]);
  }

  function confirmDelete() {
    Alert.alert(t("deleteAccount"), t("confirmDeleteAccount"), [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("deleteAccount"),
        style: "destructive",
        onPress: () =>
          void deleteAccount().catch(() => Alert.alert(t("deleteAccount"), t("syncFailed"))),
      },
    ]);
  }

  return (
    <View style={[styles.card, { direction }]}>
      <Text style={styles.email}>{account.email}</Text>
      <Text style={[styles.status, syncStatus === "error" && styles.error]}>{t(statusKey)}</Text>
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" onPress={() => void syncNow()}>
          <Text style={styles.action}>{t("syncNow")}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={confirmSignOut}>
          <Text style={styles.action}>{t("signOut")}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={confirmDelete}>
          <Text style={styles.error}>{t("deleteAccount")}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: spacing.md,
    gap: spacing.sm,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  email: { color: colors.text, fontSize: 13, fontWeight: "800" },
  status: { color: colors.textMuted, fontSize: 11 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.lg, paddingTop: spacing.xs },
  action: { color: colors.primary, fontSize: 13, fontWeight: "700" },
  error: { color: colors.expired, fontSize: 13 },
});
