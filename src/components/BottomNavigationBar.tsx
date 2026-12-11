import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { usePathname, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/FontText";
import { useLocale } from "@/localization/LocaleProvider";
import { colors, spacing } from "@/theme/tokens";
import type { DashboardMessageKey } from "@/localization/dashboardMessages";

type Destination = "home" | "members" | "finance" | "settings";
type IconName = ComponentProps<typeof Ionicons>["name"];

const destinations: Array<{
  id: Destination;
  label: DashboardMessageKey;
  icon: IconName;
}> = [
  { id: "home", label: "home", icon: "home-outline" },
  { id: "members", label: "members", icon: "people-outline" },
  { id: "finance", label: "finance", icon: "wallet-outline" },
  { id: "settings", label: "settings", icon: "settings-outline" },
];

export function BottomNavigationBar() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { direction, locale, t } = useLocale();

  function navigate(destination: Destination) {
    switch (destination) {
      case "home":
        router.navigate("/(tabs)");
        break;
      case "members":
        router.navigate("/(tabs)/members");
        break;
      case "finance":
        router.navigate("/(tabs)/finance");
        break;
      case "settings":
        router.navigate("/(tabs)/settings");
        break;
    }
  }

  function isActive(destination: Destination): boolean {
    if (destination === "home") {
      return pathname === "/" || pathname.endsWith("/index") || pathname === "/(tabs)";
    }
    return pathname.includes(`/${destination}`);
  }

  return (
    <View
      style={[
        styles.container,
        {
          minHeight: 82 + insets.bottom,
          paddingBottom: insets.bottom,
          direction,
        },
      ]}
    >
      <View style={styles.items}>
        {destinations.slice(0, 2).map((destination) => (
          <NavigationItem
            key={destination.id}
            label={t(destination.label)}
            icon={destination.icon}
            active={isActive(destination.id)}
            onPress={() => navigate(destination.id)}
          />
        ))}
        <View style={styles.centerSlot}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("scanQr")}
            onPress={() => router.push("/attendance/scan")}
            style={({ pressed }) => [styles.qrButton, pressed && styles.pressed]}
          >
            <Ionicons name="qr-code-outline" size={29} color={colors.primaryText} />
          </Pressable>
        </View>
        {destinations.slice(2).map((destination) => (
          <NavigationItem
            key={destination.id}
            label={t(destination.label)}
            icon={destination.icon}
            active={isActive(destination.id)}
            onPress={() => navigate(destination.id)}
          />
        ))}
      </View>
    </View>
  );
}

interface NavigationItemProps {
  label: string;
  icon: IconName;
  active: boolean;
  onPress: () => void;
}

function NavigationItem({ label, icon, active, onPress }: NavigationItemProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.item, pressed && styles.pressed]}
    >
      <Ionicons
        name={icon}
        size={22}
        color={active ? colors.primary : colors.textMuted}
      />
      <Text style={[styles.label, active && styles.activeText]}>
        {label}
      </Text>
      {active ? <View style={styles.activeDot} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    backgroundColor: colors.surface,
    borderTopColor: colors.border,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.sm,
  },
  items: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
  },
  item: {
    flex: 1,
    minWidth: 0,
    minHeight: 64,
    paddingHorizontal: 2,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  label: {
    maxWidth: "100%",
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "600",
    textAlign: "center",
    flexWrap: "wrap",
  },
  activeText: {
    color: colors.primary,
  },
  activeDot: {
    position: "absolute",
    top: 0,
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.primary,
  },
  centerSlot: {
    flex: 1,
    minHeight: 64,
    alignItems: "center",
  },
  qrButton: {
    position: "absolute",
    top: -19,
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 5,
    borderColor: colors.background,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primary,
  },
  pressed: {
    opacity: 0.72,
  },
});
