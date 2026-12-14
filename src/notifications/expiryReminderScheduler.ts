import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { getExpiryReminderCandidates } from "@/domain/calculations/expiryNotifications";
import type { QouraData } from "@/domain/models";
import type {
  DashboardMessageKey,
  Locale,
  MessageValues,
} from "@/localization/dashboardMessages";

export type NotificationPermissionState =
  | "unknown"
  | "granted"
  | "denied"
  | "unsupported";

type Translate = (key: DashboardMessageKey, values?: MessageValues) => string;

const notificationType = "qoura-expiry-reminder";
const channelId = "membership-expiry";
let permissionPrompted = false;

function isReminderRequest(
  request: Notifications.NotificationRequest,
): boolean {
  const data = request.content.data;
  return (
    typeof data === "object" &&
    data !== null &&
    "type" in data &&
    data.type === notificationType
  );
}

function scheduledDate(reminderDate: string, now: Date): Date {
  const [year, month, day] = reminderDate.split("-").map(Number);
  const target = new Date(year, month - 1, day, 9, 0, 0, 0);
  return target.getTime() > now.getTime()
    ? target
    : new Date(now.getTime() + 1_000);
}

function reminderDateTime(reminderDate: string): Date {
  const [year, month, day] = reminderDate.split("-").map(Number);
  return new Date(year, month - 1, day, 9, 0, 0, 0);
}

export async function reconcileExpiryReminders(
  data: QouraData,
  now: Date,
  locale: Locale,
  t: Translate,
): Promise<NotificationPermissionState> {
  if (Platform.OS === "web") {
    return "unsupported";
  }

  const candidates = getExpiryReminderCandidates(data, now);
  const desiredById = new Map(
    candidates.map((candidate) => [candidate.id, candidate]),
  );
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const scheduledById = new Map<string, Notifications.NotificationRequest[]>();

  for (const request of scheduled) {
    if (!isReminderRequest(request)) continue;
    const dataValue = request.content.data as Record<string, unknown>;
    const scheduleId = dataValue.scheduleId;
    const candidate =
      typeof scheduleId === "string" ? desiredById.get(scheduleId) : undefined;
    const valid =
      candidate !== undefined &&
      dataValue.reminderDate === candidate.reminderDate &&
      dataValue.subscriptionId === candidate.subscription.id &&
      dataValue.locale === locale;

    if (!valid) {
      await Notifications.cancelScheduledNotificationAsync(request.identifier);
      continue;
    }

    const existing = scheduledById.get(candidate.id) ?? [];
    existing.push(request);
    scheduledById.set(candidate.id, existing);
  }

  for (const [scheduleId, requests] of scheduledById) {
    for (const duplicate of requests.slice(1)) {
      await Notifications.cancelScheduledNotificationAsync(duplicate.identifier);
    }
    if (requests.length > 1) {
      scheduledById.set(scheduleId, requests.slice(0, 1));
    }
  }

  if (candidates.length === 0) {
    const existingPermissions = await Notifications.getPermissionsAsync();
    return existingPermissions.granted
      ? "granted"
      : existingPermissions.canAskAgain
        ? "unknown"
        : "denied";
  }

  const approachingReminder = candidates.some(
    (candidate) =>
      candidate.daysRemaining <= data.settings.reminderDaysBeforeExpiry &&
      reminderDateTime(candidate.reminderDate).getTime() <=
        now.getTime() + 24 * 60 * 60 * 1_000,
  );

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(channelId, {
      name: t("expiryNotificationChannel"),
      importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 250],
      lightColor: "#FF9F0A",
    });
  }

  let permissions = await Notifications.getPermissionsAsync();
  if (
    approachingReminder &&
    !permissions.granted &&
    permissions.canAskAgain &&
    !permissionPrompted
  ) {
    permissionPrompted = true;
    permissions = await Notifications.requestPermissionsAsync();
  }
  if (!permissions.granted) {
    return permissionPrompted || !permissions.canAskAgain ? "denied" : "unknown";
  }

  for (const candidate of candidates) {
    if (scheduledById.has(candidate.id)) continue;

    const scheduled = scheduledDate(candidate.reminderDate, now);
    const dateLocale = locale === "ar" ? "ar-EG-u-nu-latn" : "en-US";
    await Notifications.scheduleNotificationAsync({
      content: {
        title: t("notificationExpiryTitle"),
        body: t("notificationExpiryBody", {
          name: candidate.member.name,
          date: new Intl.DateTimeFormat(dateLocale, {
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
          }).format(new Date(candidate.expiresAt)),
        }),
        data: {
          type: notificationType,
          scheduleId: candidate.id,
          notificationId: candidate.id,
          memberId: candidate.member.id,
          subscriptionId: candidate.subscription.id,
          expiresAt: candidate.expiresAt,
          reminderDate: candidate.reminderDate,
          locale,
        },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: scheduled,
        channelId,
      },
    });
  }

  return "granted";
}
