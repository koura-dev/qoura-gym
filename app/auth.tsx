import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, TextInput } from "@/components/FontText";
import { useLocale } from "@/localization/LocaleProvider";
import { supabase, isSyncConfigured, getConfigDiagnostics } from "@/sync/supabase";

interface AuthFormProps {
  isSignUp: boolean;
  onToggle: () => void;
}

function AuthForm({ isSignUp, onToggle }: AuthFormProps) {
  const { t, direction } = useLocale();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const logoWidth = screenWidth * 0.62;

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
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.keyboardView}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + 32,
            paddingBottom: Math.max(insets.bottom + 24, 24),
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.mainContent, { direction }]}>
          <Image
            source={require("../assets/images/qoura-logo.png")}
            style={[
              styles.logo,
              { width: logoWidth, height: logoWidth },
            ]}
            resizeMode="contain"
          />

          <Text style={styles.title}>
            {isSignUp ? t("authSignUp") : t("authSignIn")}
          </Text>

          <Text style={styles.subtitle}>
            {isSignUp ? t("authSignUpSubtitle") : t("authSignInSubtitle")}
          </Text>

          <View style={styles.inputsContainer}>
            <TextInput
              accessibilityLabel={t("authEmail")}
              value={email}
              onChangeText={setEmail}
              placeholder={t("authEmail")}
              placeholderTextColor="#6B7488"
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
              placeholderTextColor="#6B7488"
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
                placeholderTextColor="#6B7488"
                secureTextEntry
                autoComplete="new-password"
                style={styles.input}
              />
            ) : null}
          </View>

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
              <ActivityIndicator color="#050B1A" size="small" />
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
      </ScrollView>
    </KeyboardAvoidingView>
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
      <View style={styles.configContainer}>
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
  keyboardView: {
    flex: 1,
    backgroundColor: "#050B1A",
  },
  scrollView: {
    flex: 1,
    backgroundColor: "#050B1A",
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  mainContent: {
    width: "100%",
    alignItems: "center",
  },
  logo: {
    alignSelf: "center",
  },
  title: {
    color: "#F5B719",
    fontSize: 26,
    fontWeight: "bold",
    textAlign: "center",
    marginTop: 28,
  },
  subtitle: {
    color: "#8A93A6",
    fontSize: 14,
    textAlign: "center",
    marginTop: 8,
  },
  inputsContainer: {
    width: "100%",
    marginTop: 12,
    gap: 24,
  },
  input: {
    width: "100%",
    height: 52,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#1E2A45",
    backgroundColor: "#0C1730",
    color: "#FFFFFF",
    fontSize: 16,
    paddingHorizontal: 16,
    textAlign: "right",
  },
  errorText: {
    color: "#FF4D4D",
    fontSize: 13,
    textAlign: "center",
    marginTop: 12,
  },
  submitButton: {
    width: "100%",
    height: 54,
    borderRadius: 14,
    backgroundColor: "#F5B719",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 24,
  },
  submitText: {
    color: "#050B1A",
    fontSize: 17,
    fontWeight: "bold",
    textAlign: "center",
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
    justifyContent: "center",
    gap: 6,
    marginTop: 24,
  },
  toggleText: {
    color: "#8A93A6",
    fontSize: 14,
  },
  toggleButton: {
    paddingVertical: 2,
  },
  toggleButtonText: {
    color: "#F5B719",
    fontSize: 14,
    fontWeight: "bold",
  },
  configContainer: {
    flex: 1,
    backgroundColor: "#050B1A",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  configMessage: {
    color: "#8A93A6",
    fontSize: 14,
    textAlign: "center",
    marginTop: 12,
  },
});
