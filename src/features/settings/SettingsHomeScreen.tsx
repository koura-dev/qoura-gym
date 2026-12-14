import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { useNetInfo } from "@react-native-community/netinfo";
import { useRouter } from "expo-router";
import { Image, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "@/components/FontText";
import { SafeAreaView } from "react-native-safe-area-context";
import { useGymData } from "@/data/GymDataProvider";
import type { SettingsPageKey } from "@/features/settings/SettingsPage";
import { useLocale } from "@/localization/LocaleProvider";
import { colors, fontFamilies, radii, spacing } from "@/theme/tokens";
import { useResponsiveLayout } from "@/theme/useResponsiveLayout";
import { signOut } from "@/sync/auth";
import { isSyncConfigured } from "@/sync/supabase";

type IconName = ComponentProps<typeof Ionicons>["name"];

const pages: Array<{
  id: SettingsPageKey;
  titleKey:
    | "gymSection"
    | "plansSection"
    | "securitySection"
    | "localSection"
    | "backupSection"
    | "developerInfo"
    | "privacyPolicyTitle"
    | "termsOfUseTitle"
    | "aboutTitle";
  hintKey:
    | "settingsGymHint"
    | "settingsPlansHint"
    | "settingsSecurityHint"
    | "settingsLocalHint"
    | "settingsBackupHint"
    | "settingsDeveloperHint"
    | "settingsPrivacyHint"
    | "settingsTermsHint"
    | "settingsAboutHint";
  icon: IconName;
}> = [
  { id: "gym", titleKey: "gymSection", hintKey: "settingsGymHint", icon: "business-outline" },
  { id: "plans", titleKey: "plansSection", hintKey: "settingsPlansHint", icon: "pricetags-outline" },
  { id: "security", titleKey: "securitySection", hintKey: "settingsSecurityHint", icon: "shield-checkmark-outline" },
  { id: "local", titleKey: "localSection", hintKey: "settingsLocalHint", icon: "phone-portrait-outline" },
  { id: "backup", titleKey: "backupSection", hintKey: "settingsBackupHint", icon: "archive-outline" },
  { id: "developer", titleKey: "developerInfo", hintKey: "settingsDeveloperHint", icon: "person-outline" },
  { id: "privacy", titleKey: "privacyPolicyTitle", hintKey: "settingsPrivacyHint", icon: "shield-checkmark-outline" },
  { id: "terms", titleKey: "termsOfUseTitle", hintKey: "settingsTermsHint", icon: "document-text-outline" },
  { id: "about", titleKey: "aboutTitle", hintKey: "settingsAboutHint", icon: "information-circle-outline" },
];

export function SettingsHomeScreen() {
  const router = useRouter();
  const { direction, t } = useLocale();
  const { contentStyle } = useResponsiveLayout(900);
  const { storageError } = useGymData();
  const network = useNetInfo();
  const offline =
    network.isConnected === false || network.isInternetReachable === false;

  return (
    <SafeAreaView edges={["top"]} style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={[styles.content, contentStyle, { direction }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.header, { direction }]}>
          <Image
            accessibilityLabel={t("brandName")}
            source={require("../../../Symbol Only.png")}
            resizeMode="contain"
            style={styles.logo}
          />
          <View style={styles.headerCopy}>
            <Text style={styles.title}>{t("settingsTitle")}</Text>
            <Text style={[styles.localText, offline && styles.offlineText]}>
              {offline ? t("offlineTitle") : t("local")}
            </Text>
          </View>
        </View>

        {storageError ? (
          <View style={[styles.errorBanner, { direction }]}>
            <Ionicons name="warning-outline" size={18} color={colors.expired} />
            <Text style={styles.errorBannerText}>
              {t("localStorageError", { error: storageError })}
            </Text>
          </View>
        ) : null}

        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/finance")}
          style={({ pressed }) => [
            styles.pageCard,
            { direction },
            pressed && styles.pressed,
          ]}
        >
          <View style={styles.pageIcon}>
            <Ionicons name="document-text-outline" size={20} color={colors.primary} />
          </View>
          <View style={styles.pageCopy}>
            <Text style={styles.pageTitle}>{t("exportReports")}</Text>
            <Text style={styles.pageHint}>{t("reportExportDescription")}</Text>
          </View>
          <Ionicons
            name={direction === "rtl" ? "chevron-back" : "chevron-forward"}
            size={18}
            color={colors.textMuted}
          />
        </Pressable>

        {pages.map((page) => (
          <Pressable
            key={page.id}
            accessibilityRole="button"
            onPress={() =>
              router.push({
                pathname: "/settings/[section]",
                params: { section: page.id },
              })
            }
            style={({ pressed }) => [
              styles.pageCard,
              { direction },
              pressed && styles.pressed,
            ]}
          >
            <View style={styles.pageIcon}>
              <Ionicons name={page.icon} size={20} color={colors.primary} />
            </View>
            <View style={styles.pageCopy}>
              <Text style={styles.pageTitle}>{t(page.titleKey)}</Text>
              <Text style={styles.pageHint}>{t(page.hintKey)}</Text>
            </View>
            <Ionicons
              name={direction === "rtl" ? "chevron-back" : "chevron-forward"}
              size={18}
              color={colors.textMuted}
            />
          </Pressable>
        ))}

        {isSyncConfigured ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => void signOut()}
            style={({ pressed }) => [
              styles.pageCard,
              styles.signOutCard,
              { direction },
              pressed && styles.pressed,
            ]}
          >
            <View style={[styles.pageIcon, styles.signOutIcon]}>
              <Ionicons name="log-out-outline" size={20} color={colors.expired} />
            </View>
            <View style={styles.pageCopy}>
              <Text style={[styles.pageTitle, styles.signOutTitle]}>{t("authSignOut")}</Text>
              <Text style={styles.pageHint}>{t("authSignOutHint")}</Text>
            </View>
          </Pressable>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: 110,
    gap: spacing.sm,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.sm,
    marginBottom: spacing.xs,
  },
  logo: {
    width: 48,
    height: 48,
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    color: colors.text,
    fontSize: 24,
    fontFamily: fontFamilies.heading,
  },
  localText: {
    color: colors.active,
    fontSize: 11,
    fontWeight: "700",
  },
  offlineText: {
    color: colors.expiring,
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.control,
    backgroundColor: "#3A2028",
  },
  errorBannerText: {
    flex: 1,
    color: colors.expired,
    fontSize: 11,
  },
  pageCard: {
    minHeight: 72,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  pageIcon: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.control,
    backgroundColor: colors.surfaceRaised,
  },
  pageCopy: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  pageTitle: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "800",
  },
  pageHint: {
    color: colors.textMuted,
    fontSize: 11,
  },
  pressed: {
    opacity: 0.78,
  },
  signOutCard: {
    borderColor: "#4A2330",
  },
  signOutIcon: {
    backgroundColor: "#3A2028",
  },
  signOutTitle: {
    color: colors.expired,
  },
});
