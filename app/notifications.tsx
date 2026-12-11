import { Ionicons } from "@expo/vector-icons";
import { Stack, useRouter } from "expo-router";
import { Alert, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "@/components/FontText";
import { SafeAreaView } from "react-native-safe-area-context";
import { useGymData } from "@/data/GymDataProvider";
import { useLocale } from "@/localization/LocaleProvider";
import { formatNumber } from "@/localization/formatNumbers";
import type { InAppNotification } from "@/domain/models";
import { colors, fontFamilies, radii, spacing } from "@/theme/tokens";
import type { NotificationPermissionState } from "@/notifications/expiryReminderScheduler";
import { useResponsiveLayout } from "@/theme/useResponsiveLayout";

export default function NotificationsScreen() {
  const router = useRouter();
  const { direction, locale, t } = useLocale();
  const { contentStyle } = useResponsiveLayout(900);
  const {
    data,
    notificationError,
    notificationPermission,
    markNotificationRead,
    markAllNotificationsRead,
  } = useGymData();
  const unreadCount = data.notifications.filter(
    (notification) => notification.status === "new",
  ).length;
  const notifications = [...data.notifications].sort(
    (left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt),
  );
  const dateLocale = locale === "ar" ? "ar-EG-u-nu-latn" : "en-US";

  function displayDate(value: string, withTime = false): string {
    return new Intl.DateTimeFormat(dateLocale, {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
    }).format(new Date(value));
  }

  function openMember(notification: InAppNotification) {
    markNotificationRead(notification.id);
    router.push({
      pathname: "/members/[memberId]",
      params: { memberId: notification.memberId },
    });
  }



  return (
    <>
      <Stack.Screen
        options={{
          animation: "fade",
          animationDuration: 180,
          presentation: "card",
          contentStyle: { backgroundColor: "#050B1A", direction },
        }}
      />
      <SafeAreaView edges={["top", "bottom"]} style={styles.safeArea}>
        <ScrollView
          contentContainerStyle={[styles.content, contentStyle, { direction }]}
          showsVerticalScrollIndicator={false}
        >
        <View style={[styles.header, { direction }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("back")}
            onPress={() => router.back()}
            style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
          >
            <Ionicons
              name={direction === "rtl" ? "arrow-forward" : "arrow-back"}
              size={21}
              color={colors.text}
            />
          </Pressable>
          <View style={styles.headerCopy}>
            <Text style={styles.title}>{t("notifications")}</Text>
            <Text style={styles.unreadCount}>
              {t("unreadNotifications", { count: formatNumber(unreadCount) })}
            </Text>
          </View>
          {unreadCount > 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={markAllNotificationsRead}
              style={({ pressed }) => [styles.markAllButton, pressed && styles.pressed]}
            >
              <Text style={styles.markAllText}>{t("markAllNotificationsRead")}</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={[styles.permissionCard, { direction }]}>
          <Ionicons
            name={permissionIcon(notificationPermission)}
            size={18}
            color={permissionColor(notificationPermission)}
          />
          <Text style={styles.permissionText}>
            {t(permissionMessage(notificationPermission))}
          </Text>
        </View>

        {notificationError ? (
          <View style={[styles.errorCard, { direction }]}>
            <Ionicons name="warning-outline" size={18} color={colors.expired} />
            <Text style={styles.errorText}>
              {t("notificationSyncError")}
            </Text>
          </View>
        ) : null}

        {notifications.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIcon}>
              <Ionicons name="notifications-outline" size={28} color={colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>{t("emptyNotifications")}</Text>
          </View>
        ) : (
          notifications.map((notification) => {
            const member = data.members.find(
              (entry) => entry.id === notification.memberId,
            );
            const isNew = notification.status === "new";
            return (
              <View
                key={notification.id}
                style={[
                  styles.notificationCard,
                  { direction },
                  isNew && styles.notificationCardNew,
                ]}
              >
                <View style={[styles.notificationHeading, { direction }]}>
                  <View style={styles.notificationIcon}>
                    <Ionicons
                      name="hourglass-outline"
                      size={19}
                      color={colors.expiring}
                    />
                  </View>
                  <View style={styles.notificationCopy}>
                    <Text style={styles.memberName}>
                      {member?.name ?? t("unknownMember")}
                    </Text>
                    <Text style={styles.notificationTitle}>
                      {t("notificationExpiryTitle")}
                    </Text>
                  </View>
                  <View style={[styles.statusBadge, isNew ? styles.newBadge : styles.readBadge]}>
                    <Text style={[styles.statusText, isNew ? styles.newText : styles.readText]}>
                      {t(isNew ? "notificationNew" : "notificationRead")}
                    </Text>
                  </View>
                </View>
                <View style={[styles.dateLine, { direction }]}>
                  <Ionicons name="calendar-outline" size={15} color={colors.textMuted} />
                  <Text style={styles.dateText}>
                    {t("notificationExpiryDate", {
                      date: displayDate(notification.expiresAt),
                    })}
                  </Text>
                </View>
                <View style={[styles.dateLine, { direction }]}>
                  <Ionicons name="time-outline" size={15} color={colors.textMuted} />
                  <Text style={styles.dateText}>
                    {t("notificationCreatedAt", {
                      date: displayDate(notification.createdAt, true),
                    })}
                  </Text>
                </View>
                <View style={[styles.actions, { direction }]}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => openMember(notification)}
                    style={({ pressed }) => [styles.primaryAction, pressed && styles.pressed]}
                  >
                    <Ionicons name="person-outline" size={16} color={colors.primaryText} />
                    <Text style={styles.primaryActionText}>{t("openMember")}</Text>
                  </Pressable>
                </View>
              </View>
            );
          })
        )}
        </ScrollView>
      </SafeAreaView>
    </>
  );
}

function permissionMessage(
  status: NotificationPermissionState,
): "notificationPermissionGranted" | "notificationPermissionDenied" | "notificationPermissionUnsupported" | "notificationPermissionUnknown" {
  switch (status) {
    case "granted":
      return "notificationPermissionGranted";
    case "denied":
      return "notificationPermissionDenied";
    case "unsupported":
      return "notificationPermissionUnsupported";
    default:
      return "notificationPermissionUnknown";
  }
}

function permissionIcon(status: NotificationPermissionState): "notifications-outline" | "notifications-off-outline" | "phone-portrait-outline" {
  return status === "granted"
    ? "notifications-outline"
    : status === "unsupported"
      ? "phone-portrait-outline"
      : "notifications-off-outline";
}

function permissionColor(status: NotificationPermissionState): string {
  return status === "granted"
    ? colors.active
    : status === "denied"
      ? colors.expiring
      : colors.textMuted;
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#050B1A",
  },
  content: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: 36,
    gap: spacing.md,
  },
  header: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: 54,
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceRaised,
  },
  headerCopy: {
    flex: 1,
    gap: 2,
  },
  title: {
    color: colors.text,
    fontSize: 21,
    fontFamily: fontFamilies.heading,
  },
  unreadCount: {
    color: colors.textMuted,
    fontSize: 11,
  },
  markAllButton: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.control,
    backgroundColor: colors.surfaceRaised,
  },
  markAllText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: "800",
  },
  permissionCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  permissionText: {
    flex: 1,
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 18,
  },
  errorCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.card,
    backgroundColor: "#3A2028",
  },
  errorText: {
    flex: 1,
    color: colors.expired,
    fontSize: 12,
    lineHeight: 18,
  },
  emptyCard: {
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.xl,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  emptyIcon: {
    width: 54,
    height: 54,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceRaised,
  },
  emptyTitle: {
    color: colors.textMuted,
    fontSize: 13,
    textAlign: "center",
  },
  notificationCard: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  notificationCardNew: {
    borderColor: `${colors.expiring}90`,
  },
  notificationHeading: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.sm,
  },
  notificationIcon: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.control,
    backgroundColor: colors.surfaceRaised,
  },
  notificationCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  memberName: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "800",
  },
  notificationTitle: {
    color: colors.textMuted,
    fontSize: 11,
  },
  statusBadge: {
    maxWidth: "100%",
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  newBadge: {
    backgroundColor: `${colors.expiring}24`,
  },
  readBadge: {
    backgroundColor: colors.surfaceRaised,
  },
  statusText: {
    flexShrink: 1,
    fontSize: 10,
    fontWeight: "800",
  },
  newText: {
    color: colors.expiring,
  },
  readText: {
    color: colors.textMuted,
  },
  dateLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  dateText: {
    flex: 1,
    color: colors.textMuted,
    fontSize: 11,
    writingDirection: "ltr",
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  primaryAction: {
    flexGrow: 1,
    flexBasis: "45%",
    minWidth: 100,
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    borderRadius: radii.control,
    backgroundColor: colors.primary,
  },
  primaryActionText: {
    color: colors.primaryText,
    fontSize: 11,
    fontWeight: "800",
  },
  whatsappAction: {
    minWidth: 110,
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: `${colors.active}70`,
    backgroundColor: colors.surfaceRaised,
  },
  whatsappText: {
    color: colors.active,
    fontSize: 11,
    fontWeight: "800",
  },
  pressed: {
    opacity: 0.78,
  },
});
