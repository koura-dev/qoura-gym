import * as Notifications from "expo-notifications";
import * as LocalAuthentication from "expo-local-authentication";
import {
  DarkTheme,
  Stack,
  ThemeProvider,
  useRouter,
} from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useFonts } from "expo-font";
import { useEffect, useState } from "react";
import {
  Platform,
  StyleSheet,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { AuthProvider, useAuth } from "@/auth/AuthProvider";
import { GymDataProvider, useGymData } from "@/data/GymDataProvider";
import { LocaleProvider, useLocale } from "@/localization/LocaleProvider";
import { PinGateModal } from "@/features/security/PinGateModal";
import {
  hasDashboardPin,
  isDashboardPinStorageAvailable,
} from "@/security/dashboardPin";

void SplashScreen.preventAutoHideAsync().catch((error) => {
  console.error("Could not keep the native splash screen visible.", error);
});
SplashScreen.setOptions({ duration: 450, fade: true });

if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: false,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

const qouraNavigationTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: "#F5B719",
    background: "#050B1A",
    card: "#050B1A",
    text: "#F7F8FC",
    border: "#202D47",
    notification: "#F0444D",
  },
};

function NotificationObserver() {
  const router = useRouter();
  const { markNotificationRead } = useGymData();

  useEffect(() => {
    function openMemberFromNotification(
      notification: Notifications.Notification,
    ) {
      const payload = notification.request.content.data;
      if (
        payload &&
        payload.type === "qoura-expiry-reminder" &&
        typeof payload.memberId === "string"
      ) {
        if (typeof payload.notificationId === "string") {
          markNotificationRead(payload.notificationId);
        }
        router.push({
          pathname: "/members/[memberId]",
          params: { memberId: payload.memberId },
        });
        Notifications.clearLastNotificationResponse();
      }
    }

    const lastResponse = Notifications.getLastNotificationResponse();
    if (lastResponse) {
      openMemberFromNotification(lastResponse.notification);
    }
    const listener =
      Notifications.addNotificationResponseReceivedListener((response) =>
        openMemberFromNotification(response.notification),
      );
    return () => listener.remove();
  }, [markNotificationRead, router]);

  return null;
}

function StartupAuthGate({ children }: { children: React.ReactNode }) {
  const [authenticated, setAuthenticated] = useState(false);
  const [pinModalVisible, setPinModalVisible] = useState(false);
  const [pinConfigured, setPinConfigured] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);

  useEffect(() => {
    let active = true;
    async function performStartupAuth() {
      try {
        const hasHardware = await LocalAuthentication.hasHardwareAsync();
        const isEnrolled = await LocalAuthentication.isEnrolledAsync();

        if (hasHardware && isEnrolled) {
          const result = await LocalAuthentication.authenticateAsync({
            promptMessage: "التحقق البيومتري لفتح تطبيق Qoura",
            fallbackLabel: "استخدام الرقم السري",
            cancelLabel: "إلغاء",
          });
          if (result.success) {
            if (active) {
              setAuthenticated(true);
              setAuthChecked(true);
            }
            return;
          }
        }

        // Fallback to PIN if biometric not available/failed
        const pinAvailable = await isDashboardPinStorageAvailable();
        if (pinAvailable) {
          const configured = await hasDashboardPin();
          if (active) {
            setPinConfigured(configured);
            if (configured) {
              setPinModalVisible(true);
            } else {
              setAuthenticated(true);
            }
            setAuthChecked(true);
          }
        } else {
          if (active) {
            setAuthenticated(true);
            setAuthChecked(true);
          }
        }
      } catch (e) {
        console.error("Startup auth error", e);
        if (active) {
          setAuthenticated(true);
          setAuthChecked(true);
        }
      }
    }

    void performStartupAuth();
    return () => {
      active = false;
    };
  }, []);

  if (!authChecked) {
    return <View style={styles.root} />;
  }

  if (!authenticated) {
    return (
      <View style={styles.root}>
        <PinGateModal
          visible={pinModalVisible}
          configured={pinConfigured}
          description="التحقق البيومتري غير متاح، يرجى إدخال الرقم السري لفتح التطبيق"
          onClose={() => {
            // Keep modal until authenticated
          }}
          onSuccess={() => {
            setPinModalVisible(false);
            setAuthenticated(true);
          }}
        />
      </View>
    );
  }

  return <>{children}</>;
}

function RootStack() {
  const { direction } = useLocale();

  return (
    <ThemeProvider value={qouraNavigationTheme}>
      <View style={styles.root}>
        <NotificationObserver />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: "#050B1A", direction },
          }}
        />
      </View>
    </ThemeProvider>
  );
}

function AppShell() {
  const { account } = useAuth();

  // Remounted per account so one gym's data never carries over to another.
  return (
    <GymDataProvider key={account?.id ?? "local"}>
      <LocaleProvider>
        <View style={styles.root}>
          <StartupAuthGate>
            <RootStack />
          </StartupAuthGate>
        </View>
      </LocaleProvider>
    </GymDataProvider>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    TajawalRegular: require("../assets/fonts/Tajawal-Regular.ttf"),
    TajawalMedium: require("../assets/fonts/Tajawal-Medium.ttf"),
    TajawalBold: require("../assets/fonts/Tajawal-Bold.ttf"),
    TajawalExtraBold: require("../assets/fonts/Tajawal-ExtraBold.ttf"),
  });

  useEffect(() => {
    if (fontError) {
      console.error("Could not load Qoura fonts.", fontError);
    }
  }, [fontError]);

  const fontsReady = fontsLoaded || fontError !== null;

  useEffect(() => {
    if (!fontsReady) return;
    void SplashScreen.hideAsync().catch((error) => {
      console.error("Could not hide the native splash screen.", error);
    });
  }, [fontsReady]);

  return (
    <>
      <StatusBar style="light" />
      <View style={styles.root}>
        {fontsReady ? (
          <AuthProvider>
            <AppShell />
          </AuthProvider>
        ) : null}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#050B1A",
  },
});
