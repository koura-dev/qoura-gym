import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  StyleSheet,
  View,
} from "react-native";
import { Text, TextInput } from "@/components/FontText";
import { Pressable } from "react-native";
import { useLocale } from "@/localization/LocaleProvider";
import { colors, radii, spacing } from "@/theme/tokens";
import { supabase, isSyncConfigured, getConfigDiagnostics } from "@/sync/supabase";
import { router } from "expo-router";

interface AuthScreenProps {
  isSignUp: boolean;
  onToggle: () => void;
}

function AuthForm({ isSignUp, onToggle }: AuthScreenProps) {
  const { t, direction } = useLocale();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit() {
    setError("");
    Keyboard.dismiss();

    const emailTrimmed = email.trim();
    const passwordTrimmed = password.trim();

    if (!emailTrimmed || !passwordTrimmed) {
      setError(t("authFillAllFields"));
      return;
    }

    if (isSignUp) {
      if (passwordTrimmed.length < 6) {
        setError(t("authPasswordTooShort"));
        return;
      }
      if (passwordTrimmed !== confirmPassword.trim()) {
        setError(t("authPasswordsMismatch"));
        return;
      }
    }

    setLoading(true);
    try {
      if (isSignUp) {
        const { error: signUpError } = await supabase!.auth.signUp({
          email: emailTrimmed,
          password: passwordTrimmed,
        });
        if (signUpError) throw signUpError;
        Alert.alert(t("authSignUpSuccessTitle"), t("authSignUpSuccessMessage"));
        onToggle();
      } else {
        const { error: signInError } = await supabase!.auth.signInWithPassword({
          email: emailTrimmed,
          password: passwordTrimmed,
        });
        if (signInError) throw signInError;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : t("authUnknownError");
      setError(message);
    } finally {
      if (loading) setLoading(false);
    }
  }

  return (
    <View style={[styles.container, { direction }]}>
      <View style={styles.card}>
        <Text style={styles.title}>{isSignUp ? t("authSignUp") : t("authSignIn")}</Text>
        <Text style={styles.subtitle}>
          {isSignUp ? t("authSignUpSubtitle") : t("authSignInSubtitle")}
        </Text>

        <TextInput
          accessibilityLabel={t("authEmail")}
          value={email}
          onChangeText={setEmail}
          placeholder={t("authEmail")}
          placeholderTextColor={colors.textMuted}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          style={styles.input}
        />

        <TextInput
          accessibilityLabel={t("authPassword")}
          value={password}
          onChangeText={setPassword}
          placeholder={t("authPassword")}
          placeholderTextColor={colors.textMuted}
          secureTextEntry
          autoComplete={isSignUp ? "new-password" : "password"}
          style={styles.input}
        />

        {isSignUp ? (
          <TextInput
            accessibilityLabel={t("authConfirmPassword")}
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            placeholder={t("authConfirmPassword")}
            placeholderTextColor={colors.textMuted}
            secureTextEntry
            autoComplete="new-password"
            style={styles.input}
          />
        ) : null}

        {error ? (
          <Text accessibilityRole="alert" style={styles.errorText}>
            {error}
          </Text>
        ) : null}

        <Pressable
          accessibilityRole="button"
          onPress={() => void handleSubmit()}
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
            <Text style={styles.submitText}>
              {isSignUp ? t("authSignUp") : t("authSignIn")}
            </Text>
          )}
        </Pressable>

        <View style={styles.toggleContainer}>
          <Text style={styles.toggleText}>
            {isSignUp ? t("authHaveAccount") : t("authNoAccount")}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={onToggle}
            style={styles.toggleButton}
          >
            <Text style={styles.toggleButtonText}>
              {isSignUp ? t("authSignIn") : t("authSignUp")}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

export default function AuthScreen() {
  const [isSignUp, setIsSignUp] = useState(false);

  if (!isSyncConfigured) {
    const diag = getConfigDiagnostics();
    const missingParts: string[] = [];
    if (!diag.hasEnvUrl && !diag.hasExtraUrl) missingParts.push("EXPO_PUBLIC_SUPABASE_URL");
    if (!diag.hasEnvKey && !diag.hasExtraKey) missingParts.push("EXPO_PUBLIC_SUPABASE_ANON_KEY");

    const resolvedHost = diag.resolvedUrl ? new URL(diag.resolvedUrl).hostname : null;

    return (
      <View style={styles.container}>
        <View style={styles.card}>
          <Text style={styles.title}>الإعدادات ناقصة</Text>
          <Text style={styles.configMessage}>
            {missingParts.length > 0
              ? `مفقود: ${missingParts.join("، ")}`
              : "الإعدادات ناقصة، شغّل التطبيق بعد ضبط ملف .env"}
          </Text>
          {resolvedHost ? (
            <Text style={styles.configMessage}>
              المضيف: {resolvedHost}
            </Text>
          ) : null}
        </View>
      </View>
    );
  }

  return (
    <AuthForm
      isSignUp={isSignUp}
      onToggle={() => setIsSignUp((prev) => !prev)}
    />
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: "center",
    padding: spacing.lg,
  },
  card: {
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
  title: {
    color: colors.text,
    fontSize: 24,
    fontWeight: "800",
    textAlign: "center",
    marginBottom: spacing.xs,
  },
  subtitle: {
    color: colors.textMuted,
    fontSize: 14,
    textAlign: "center",
    marginBottom: spacing.md,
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
    marginBottom: spacing.sm,
  },
  errorText: {
    color: colors.expired,
    fontSize: 13,
    textAlign: "center",
    marginBottom: spacing.xs,
  },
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
  toggleContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    marginTop: spacing.md,
  },
  toggleText: {
    color: colors.textMuted,
    fontSize: 14,
  },
  toggleButton: {
    paddingVertical: 2,
  },
  toggleButtonText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: "700",
  },
  configMessage: {
    color: colors.textMuted,
    fontSize: 14,
    textAlign: "center",
    marginTop: spacing.sm,
  },
});
