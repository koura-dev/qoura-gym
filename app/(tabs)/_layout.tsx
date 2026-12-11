import { Tabs } from "expo-router";
import { BottomNavigationBar } from "@/components/BottomNavigationBar";
import { useLocale } from "@/localization/LocaleProvider";
import { colors } from "@/theme/tokens";

export default function TabLayout() {
  const { direction, t } = useLocale();

  return (
    <Tabs
      tabBar={() => <BottomNavigationBar />}
      screenOptions={{
        headerShown: false,
        freezeOnBlur: false,
        sceneStyle: { backgroundColor: colors.background, direction },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t("home") }} />
      <Tabs.Screen name="members" options={{ title: t("members") }} />
      <Tabs.Screen name="finance" options={{ title: t("finance") }} />
      <Tabs.Screen name="settings" options={{ title: t("settings") }} />
    </Tabs>
  );
}
