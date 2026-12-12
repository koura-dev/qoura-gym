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
  ActivityIndicator,
  Alert,
  Platform,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { GymDataProvider, useGymData } from "@/data/GymDataProvider";
import { LocaleProvider, useLocale } from "@/localization/LocaleProvider";
import { PinGateModal } from "@/features/security/PinGateModal";
import {
  hasDashboardPin,
  isDashboardPinStorageAvailable,
} from "@/security/dashboardPin";
import { getSession, ensureGymForUser, signOut, subscribeToAuthChanges, getGymId, checkUserHasGym, createGymForUser } from "@/sync/auth";
import { supabase, isSyncConfigured } from "@/sync/supabase";
import { Pressable, Text } from "react-native";
import { colors, radii, spacing } from "@/theme/tokens";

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

function SupabaseAuthGate({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<{ userId: string; email: string } | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [gymReady, setGymReady] = useState(false);
  const [gymStatus, setGymStatus] = useState<"active" | "pending" | null>(null);
  const [gymError, setGymError] = useState<string | null>(null);
  const [showCreateGym, setShowCreateGym] = useState(false);
  const [createGymError, setCreateGymError] = useState<string | null>(null);
  const { t } = useLocale();

  const handleCreateGym = async (gymName: string) => {
    setCreateGymError(null);
    const currentSession = await getSession();
    if (!currentSession) return;

    try {
      await createGymForUser(currentSession.userId, gymName);
      // Fetch gym status after creation
      const gymId = await getGymId();
      if (gymId && isSyncConfigured) {
        const { data: gym, error: gymFetchError } = await supabase!
          .from("gyms")
          .select("id,name,status")
          .eq("id", gymId)
          .single();
        if (!gymFetchError && gym) {
          setGymStatus(gym.status as "active" | "pending");
        }
      }
      setShowCreateGym(false);
    } catch (e) {
      console.error("Failed to create gym", e);
      if (e instanceof Error && e.message === "gymNameRequired") {
        setCreateGymError(t("gymNameRequired"));
      } else if (e instanceof Error && e.message === "gymCreateError") {
        setCreateGymError(t("gymCreateError"));
      }
    }
  };

  useEffect(() => {
    let active = true;

    async function checkInitialSession() {
      const currentSession = await getSession();
      if (active) {
        if (currentSession) {
          setSession({ userId: currentSession.userId, email: currentSession.email });
          try {
            await ensureGymForUser(currentSession.userId, currentSession.email);
            // Fetch gym status after ensuring gym exists
            const gymId = await getGymId();
            if (gymId && isSyncConfigured) {
              const { data: gym, error: gymFetchError } = await supabase!
                .from("gyms")
                .select("id,name,status")
                .eq("id", gymId)
                .single();
              if (!gymFetchError && gym) {
                setGymStatus(gym.status as "active" | "pending");
              }
            }
            setGymReady(true);
          } catch (e) {
            console.error("Failed to ensure gym for user", e);
            if (e instanceof Error && e.message === "gymCreateError") {
              setGymError(t("gymCreateError"));
              setGymReady(true);
            } else if (e instanceof Error && e.message === "gymCreationNeeded") {
              // User needs to create a gym
              setShowCreateGym(true);
              setGymReady(true);
            } else {
              setGymReady(true);
            }
          }
        } else {
          setGymReady(true);
        }
        setCheckingAuth(false);
      }
    }

    void checkInitialSession();

    const unsubscribe = subscribeToAuthChanges((newSession) => {
      if (active) {
        if (newSession) {
          setSession({ userId: newSession.userId, email: newSession.email });
          ensureGymForUser(newSession.userId, newSession.email)
            .then(async () => {
              const gymId = await getGymId();
              if (gymId && isSyncConfigured) {
                const { data: gym, error: gymFetchError } = await supabase!
                  .from("gyms")
                  .select("id,name,status")
                  .eq("id", gymId)
                  .single();
                if (!gymFetchError && gym) {
                  setGymStatus(gym.status as "active" | "pending");
                }
              }
            })
            .catch((e) => {
              console.error("Failed to ensure gym for user", e);
              if (e instanceof Error && e.message === "gymCreateError") {
                setGymError(t("gymCreateError"));
              } else if (e instanceof Error && e.message === "gymCreationNeeded") {
                setShowCreateGym(true);
              }
            })
            .finally(() => {
              setGymReady(true);
            });
        } else {
          setSession(null);
          setGymStatus(null);
          setGymError(null);
          setShowCreateGym(false);
          setGymReady(true);
        }
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [t]);

  if (checkingAuth || !gymReady) {
    return <View style={styles.root} />;
  }

  if (gymError) {
    return (
      <View style={styles.errorContainer}>
        <Text style={styles.errorText}>{gymError}</Text>
      </View>
    );
  }

  if (!session) {
    return <AuthScreenWrapper />;
  }

  if (showCreateGym) {
    return <CreateGymScreen onCreateGym={handleCreateGym} t={t} error={createGymError} />;
  }

  if (gymStatus === "pending") {
    return <PendingApprovalScreen onSignOut={signOut} t={t} />;
  }

  return <LocalAuthGate>{children}</LocalAuthGate>;
}

function PendingApprovalScreen({
  onSignOut,
  t,
}: {
  onSignOut: () => Promise<void>;
  t: ReturnType<typeof useLocale>["t"];
}) {
  const handleSignOut = async () => {
    await onSignOut();
  };

  return (
    <View style={styles.pendingContainer}>
      <View style={styles.pendingCard}>
        <Text style={styles.pendingTitle}>{t("authSignIn")}</Text>
        <Text style={styles.pendingMessage}>{t("gymPendingApproval")}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={handleSignOut}
          style={({ pressed }: { pressed: boolean }) => [
            styles.signOutButton,
            pressed && styles.signOutButtonPressed,
          ]}
        >
          <Text style={styles.signOutButtonText}>{t("authSignIn")}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function CreateGymScreen({
  onCreateGym,
  t,
  error,
}: {
  onCreateGym: (gymName: string) => void;
  t: ReturnType<typeof useLocale>["t"];
  error: string | null;
}) {
  const [gymName, setGymName] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = () => {
    const trimmed = gymName.trim();
    if (!trimmed) {
      // Error will be shown via the error prop
      return;
    }
    setLoading(true);
    onCreateGym(trimmed);
  };

  return (
    <View style={styles.pendingContainer}>
      <View style={styles.pendingCard}>
        <Text style={styles.pendingTitle}>{t("createGymTitle")}</Text>
        <Text style={styles.pendingMessage}>{t("createGymSubtitle")}</Text>
        <View style={styles.inputContainer}>
          <Text style={styles.inputLabel}>{t("gymNameLabel")}</Text>
          <TextInput
            accessibilityLabel={t("gymNameLabel")}
            value={gymName}
            onChangeText={setGymName}
            placeholder={t("gymNamePlaceholder")}
            placeholderTextColor={colors.textMuted}
            style={styles.input}
            autoCapitalize="words"
            autoComplete="off"
          />
        </View>
        {error ? (
          <Text accessibilityRole="alert" style={styles.errorText}>
            {error}
          </Text>
        ) : null}
        <Pressable
          accessibilityRole="button"
          onPress={handleSubmit}
          disabled={loading}
          style={({ pressed }: { pressed: boolean }) => [
            styles.submitButton,
            loading && styles.disabled,
            pressed && styles.pressed,
          ]}
        >
          {loading ? (
            <ActivityIndicator color={colors.primaryText} size="small" />
          ) : (
            <Text style={styles.submitText}>{t("createGymButton")}</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

function AuthScreenWrapper() {
  const [AuthScreen, setAuthScreen] = useState<React.ComponentType | null>(null);

  useEffect(() => {
    import("./auth").then((module) => {
      setAuthScreen(() => module.default);
    });
  }, []);

  if (!AuthScreen) {
    return <View style={styles.root} />;
  }

  return <AuthScreen />;
}

function LocalAuthGate({ children }: { children: React.ReactNode }) {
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
          onClose={() => {}}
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

function AppShell({ fontsReady }: { fontsReady: boolean }) {
  useEffect(() => {
    if (!fontsReady) {
      return;
    }

    void SplashScreen.hideAsync().catch((error) => {
      console.error("Could not hide the native splash screen.", error);
    });
  }, [fontsReady]);

  return (
    <View style={styles.root}>
      {fontsReady ? (
        <SupabaseAuthGate>
          <RootStack />
        </SupabaseAuthGate>
      ) : null}
    </View>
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

  return (
    <>
      <StatusBar style="light" />
      <GymDataProvider>
        <LocaleProvider>
          <AppShell fontsReady={fontsLoaded || fontError !== null} />
        </LocaleProvider>
      </GymDataProvider>
    </>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#050B1A",
  },
  errorContainer: {
    flex: 1,
    backgroundColor: "#050B1A",
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.lg,
  },
  errorText: {
    color: colors.expired,
    fontSize: 16,
    textAlign: "center",
  },
  pendingContainer: {
    flex: 1,
    backgroundColor: "#050B1A",
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.lg,
  },
  pendingCard: {
    width: "100%",
    maxWidth: 400,
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.xl,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  pendingTitle: {
    color: colors.text,
    fontSize: 24,
    fontWeight: "800",
    textAlign: "center",
    marginBottom: spacing.xs,
  },
  pendingMessage: {
    color: colors.textMuted,
    fontSize: 16,
    textAlign: "center",
    marginBottom: spacing.md,
  },
  signOutButton: {
    width: "100%",
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    borderRadius: radii.control,
    backgroundColor: colors.expired,
    marginTop: spacing.xs,
  },
  signOutButtonPressed: {
    opacity: 0.8,
  },
  signOutButtonText: {
    color: colors.primaryText,
    fontSize: 16,
    fontWeight: "800",
  },
  inputContainer: {
    width: "100%",
    gap: spacing.xs,
  },
  inputLabel: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "600",
  },
  input: {
    width: "100%",
    minHeight: 48,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    color: colors.text,
    fontSize: 16,
    paddingHorizontal: spacing.md,
  },
  // Re-declare styles used by CreateGymScreen (TypeScript inference limitation)
  submitButton: {
    width: "100%",
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    borderRadius: radii.control,
    backgroundColor: colors.primary,
    marginTop: spacing.xs,
  },
  submitText: {
    color: colors.primaryText,
    fontSize: 16,
    fontWeight: "800",
  },
  disabled: {
    opacity: 0.6,
  },
  pressed: {
    opacity: 0.76,
  },
});
