import arabicMessages from "@/localization/locales/ar/dashboard.json";
import englishMessages from "@/localization/locales/en/dashboard.json";
import arabicMemberMessages from "@/localization/locales/ar/members.json";
import englishMemberMessages from "@/localization/locales/en/members.json";
import arabicAttendanceMessages from "@/localization/locales/ar/attendance.json";
import englishAttendanceMessages from "@/localization/locales/en/attendance.json";
import arabicFinanceMessages from "@/localization/locales/ar/finance.json";
import englishFinanceMessages from "@/localization/locales/en/finance.json";
import arabicSettingsMessages from "@/localization/locales/ar/settings.json";
import englishSettingsMessages from "@/localization/locales/en/settings.json";

export type Locale = "ar" | "en";
export const DEFAULT_LOCALE: Locale = "ar";
const combinedArabicMessages = {
  ...arabicMessages,
  ...arabicMemberMessages,
  ...arabicAttendanceMessages,
  ...arabicFinanceMessages,
  ...arabicSettingsMessages,
};
const combinedEnglishMessages = {
  ...englishMessages,
  ...englishMemberMessages,
  ...englishAttendanceMessages,
  ...englishFinanceMessages,
  ...englishSettingsMessages,
};

export type DashboardMessageKey = keyof typeof combinedArabicMessages;
export type MessageValues = Record<string, string | number>;

const dictionaries: Record<Locale, Record<DashboardMessageKey, string>> = {
  ar: combinedArabicMessages,
  en: combinedEnglishMessages,
};

export function translateDashboardMessage(
  locale: Locale,
  key: DashboardMessageKey,
  values: MessageValues = {},
): string {
  return dictionaries[locale][key].replace(/\{\{(\w+)\}\}/g, (placeholder, name: string) => {
    const value = values[name];
    return value === undefined ? placeholder : String(value);
  });
}
