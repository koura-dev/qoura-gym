import { Redirect, Stack, useLocalSearchParams } from "expo-router";
import {
  SettingsPageScreen,
  type SettingsPageKey,
} from "@/features/settings/SettingsPage";
import { useLocale } from "@/localization/LocaleProvider";

const pageKeys: SettingsPageKey[] = [
  "gym",
  "plans",
  "security",
  "local",
  "backup",
  "developer",
  "privacy",
  "terms",
  "about",
];

export default function SettingsPageRoute() {
  const params = useLocalSearchParams<{ section?: string | string[] }>();
  const { direction } = useLocale();
  const section = Array.isArray(params.section)
    ? params.section[0]
    : params.section;

  if (!isSettingsPageKey(section)) {
    return <Redirect href="/(tabs)/settings" />;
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
      <SettingsPageScreen section={section} />
    </>
  );
}

function isSettingsPageKey(value: string | undefined): value is SettingsPageKey {
  return value !== undefined && pageKeys.some((key) => key === value);
}
