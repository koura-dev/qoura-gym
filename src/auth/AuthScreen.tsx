import { useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Text, TextInput } from "@/components/FontText";
import { supabase } from "@/sync/supabase";
import { colors, fontFamilies, radii, spacing } from "@/theme/tokens";

// This screen shows before any gym data is loaded, so it keeps its own strings.
const strings = {
  ar: {
    signIn: "تسجيل الدخول",
    signUp: "إنشاء حساب",
    email: "البريد الإلكتروني",
    password: "كلمة المرور (8 أحرف على الأقل)",
    toSignUp: "معندكش حساب؟ إنشاء حساب",
    toSignIn: "عندك حساب؟ تسجيل الدخول",
    invalid: "اكتب بريد صحيح وكلمة مرور 8 أحرف على الأقل.",
    wrong: "البريد أو كلمة المرور غير صحيحة.",
    exists: "البريد ده مسجل قبل كده.",
    unconfirmed: "فعّل الحساب من الرسالة اللي وصلت على بريدك الأول.",
    confirm: "تم إنشاء الحساب. افتح بريدك وفعّله ثم سجّل الدخول.",
    failed: "تعذر الاتصال. راجع النت وحاول تاني.",
    notice: "أي بيانات موجودة على الجهاز هتترفع على أول حساب يسجل دخول.",
    language: "English",
  },
  en: {
    signIn: "Sign in",
    signUp: "Create account",
    email: "Email",
    password: "Password (at least 8 characters)",
    toSignUp: "No account? Create one",
    toSignIn: "Have an account? Sign in",
    invalid: "Enter a valid email and a password of at least 8 characters.",
    wrong: "Wrong email or password.",
    exists: "This email is already registered.",
    unconfirmed: "Confirm your account from the email we sent first.",
    confirm: "Account created. Confirm it from your email, then sign in.",
    failed: "Could not connect. Check your internet and try again.",
    notice: "Data already on this device is uploaded to the first account that signs in.",
    language: "العربية",
  },
};

export function AuthScreen() {
  const [locale, setLocale] = useState<"ar" | "en">("ar");
  const [creating, setCreating] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<keyof (typeof strings)["ar"] | null>(null);
  const [busy, setBusy] = useState(false);
  const t = strings[locale];
  const rtl = locale === "ar";
  const textDirection = { writingDirection: rtl ? "rtl" : "ltr" } as const;

  async function submit() {
    if (!supabase || busy) return;
    const credentials = { email: email.trim(), password };
    if (!/^\S+@\S+\.\S+$/.test(credentials.email) || password.length < 8) {
      setMessage("invalid");
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const { data, error } = creating
        ? await supabase.auth.signUp(credentials)
        : await supabase.auth.signInWithPassword(credentials);
      if (error) {
        setMessage(
          error.code === "invalid_credentials"
            ? "wrong"
            : error.code === "user_already_exists"
              ? "exists"
              : error.code === "email_not_confirmed"
                ? "unconfirmed"
                : "failed",
        );
      } else if (creating && !data.session) {
        setCreating(false);
        setMessage("confirm");
      }
    } catch {
      setMessage("failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerStyle={[styles.content, { direction: rtl ? "rtl" : "ltr" }]}
          keyboardShouldPersistTaps="handled"
        >
          <Image source={require("../../Symbol Only.png")} resizeMode="contain" style={styles.logo} />
          <Text style={[styles.title, textDirection]}>{creating ? t.signUp : t.signIn}</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder={t.email}
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            autoComplete="email"
            style={styles.input}
          />
          <TextInput
            value={password}
            onChangeText={setPassword}
            placeholder={t.password}
            placeholderTextColor={colors.textMuted}
            secureTextEntry
            autoCapitalize="none"
            autoComplete={creating ? "new-password" : "current-password"}
            onSubmitEditing={() => void submit()}
            style={styles.input}
          />
          {message ? <Text style={[styles.message, textDirection]}>{t[message]}</Text> : null}
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void submit()}
            style={[styles.button, busy && styles.busy]}
          >
            {busy ? (
              <ActivityIndicator color={colors.primaryText} />
            ) : (
              <Text style={styles.buttonText}>{creating ? t.signUp : t.signIn}</Text>
            )}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setCreating(!creating);
              setMessage(null);
            }}
          >
            <Text style={styles.link}>{creating ? t.toSignIn : t.toSignUp}</Text>
          </Pressable>
          <Text style={[styles.notice, textDirection]}>{t.notice}</Text>
          <Pressable accessibilityRole="button" onPress={() => setLocale(rtl ? "en" : "ar")}>
            <Text style={styles.notice}>{t.language}</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  fill: { flex: 1 },
  content: {
    flexGrow: 1,
    justifyContent: "center",
    width: "100%",
    maxWidth: 460,
    alignSelf: "center",
    padding: spacing.lg,
    gap: spacing.md,
  },
  logo: { width: 96, height: 96, alignSelf: "center" },
  title: { color: colors.text, fontSize: 24, fontFamily: fontFamilies.heading, textAlign: "center" },
  input: {
    minHeight: 52,
    paddingHorizontal: spacing.md,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
    writingDirection: "ltr",
    textAlign: "left",
  },
  message: { color: colors.expiring, fontSize: 13, textAlign: "center" },
  button: {
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.control,
    backgroundColor: colors.primary,
  },
  busy: { opacity: 0.7 },
  buttonText: { color: colors.primaryText, fontSize: 15, fontFamily: fontFamilies.bold },
  link: { color: colors.primary, fontSize: 13, textAlign: "center" },
  notice: { color: colors.textMuted, fontSize: 11, textAlign: "center" },
});
