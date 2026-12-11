import { Ionicons } from "@expo/vector-icons";
import * as LocalAuthentication from "expo-local-authentication";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { Text, TextInput } from "@/components/FontText";
import { ModalKeyboardView } from "@/components/ModalKeyboardView";
import { useLocale } from "@/localization/LocaleProvider";
import { formatNumber, toLatinDigits } from "@/localization/formatNumbers";
import {
  hasDashboardPin,
  isDashboardPinStorageAvailable,
  saveDashboardPin,
  verifyDashboardPin,
} from "@/security/dashboardPin";
import { colors, radii, spacing } from "@/theme/tokens";

interface PinGateModalProps {
  visible: boolean;
  configured: boolean;
  description?: string;
  onClose: () => void;
  onSuccess: () => void;
}

export function PinGateModal({
  visible,
  configured,
  description,
  onClose,
  onSuccess,
}: PinGateModalProps) {
  const { direction, t } = useLocale();
  const [pin, setPin] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);

  useEffect(() => {
    if (visible) {
      setPin("");
      setConfirmation("");
      setError("");
      setLoading(false);
      checkBiometrics();
    }
  }, [visible, configured]);

  async function checkBiometrics() {
    try {
      const compatible = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      const available = compatible && enrolled;
      setBiometricAvailable(available);
      if (available && configured) {
        void handleBiometricAuth();
      }
    } catch {
      setBiometricAvailable(false);
    }
  }

  async function handleBiometricAuth() {
    try {
      setLoading(true);
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: t("pinEnterTitle"),
        fallbackLabel: t("enterPin"),
        cancelLabel: t("cancel"),
      });
      if (result.success) {
        onSuccess();
      }
    } catch (e) {
      console.error("Biometric auth error", e);
    } finally {
      setLoading(false);
    }
  }

  function updateDigits(value: string, setter: (val: string) => void) {
    const clean = toLatinDigits(value).replace(/[^\d]/g, "").slice(0, 4);
    setter(clean);
  }

  async function submit() {
    setError("");
    const normalizedPin = pin.trim();
    if (!/^\d{4}$/.test(normalizedPin)) {
      setError(t("pinDigitsError"));
      return;
    }
    if (!configured && normalizedPin !== confirmation.trim()) {
      setError(t("pinMismatch"));
      return;
    }

    setLoading(true);
    try {
      if (!(await isDashboardPinStorageAvailable())) {
        setError(t("secureStorageUnavailable"));
        return;
      }
      if (configured) {
        const valid = await verifyDashboardPin(normalizedPin);
        if (!valid) {
          setError(t("incorrectPin"));
          return;
        }
        onSuccess();
      } else {
        await saveDashboardPin(normalizedPin);
        onSuccess();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t("secureStorageError"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <ModalKeyboardView style={styles.overlay}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("cancel")}
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <View style={[styles.card, { direction }]}>
          <View style={styles.iconContainer}>
            <Ionicons name="key-outline" size={26} color={colors.primary} />
          </View>
          <Text style={styles.title}>
            {configured ? t("pinEnterTitle") : t("pinSetupTitle")}
          </Text>
          <Text style={styles.description}>
            {description || (configured ? t("pinEnterDescription") : t("pinSetupDescription"))}
          </Text>

          {biometricAvailable && configured ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("enterPin")}
              onPress={() => void handleBiometricAuth()}
              style={({ pressed }) => [styles.biometricButton, pressed && styles.pressed]}
            >
              <Ionicons name="finger-print-outline" size={22} color={colors.primary} />
              <Text style={styles.biometricText}>{t("enterPin")}</Text>
            </Pressable>
          ) : null}

          <TextInput
            accessibilityLabel={t("pin")}
            value={pin}
            onChangeText={(value) => updateDigits(value, setPin)}
            placeholder={t("pin")}
            placeholderTextColor={colors.textMuted}
            keyboardType="number-pad"
            secureTextEntry
            maxLength={4}
            style={styles.input}
          />

          {!configured ? (
            <TextInput
              accessibilityLabel={t("confirmPin")}
              value={confirmation}
              onChangeText={(value) => updateDigits(value, setConfirmation)}
              placeholder={t("confirmPin")}
              placeholderTextColor={colors.textMuted}
              keyboardType="number-pad"
              secureTextEntry
              maxLength={4}
              style={styles.input}
            />
          ) : null}

          {error ? (
            <Text accessibilityRole="alert" style={styles.errorText}>
              {error}
            </Text>
          ) : null}

          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              onPress={onClose}
              style={({ pressed }) => [styles.cancelButton, pressed && styles.pressed]}
            >
              <Text style={styles.cancelText}>{t("cancel")}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => void submit()}
              disabled={loading}
              style={({ pressed }) => [
                styles.submitButton,
                loading && styles.disabled,
                pressed && styles.pressed,
              ]}
            >
              {loading ? (
                <ActivityIndicator color={colors.primaryText} size="small" />
              ) : null}
              <Text style={styles.submitText}>
                {configured ? t("verifyPin") : t("savePin")}
              </Text>
            </Pressable>
          </View>
        </View>
      </ModalKeyboardView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.lg,
    backgroundColor: "rgba(0, 0, 0, 0.78)",
  },
  card: {
    width: "100%",
    maxWidth: 380,
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  iconContainer: {
    width: 54,
    height: 54,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 27,
    backgroundColor: colors.surfaceRaised,
    marginBottom: spacing.xs,
  },
  title: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "800",
    textAlign: "center",
  },
  description: {
    color: colors.textMuted,
    fontSize: 13,
    textAlign: "center",
    marginBottom: spacing.xs,
  },
  biometricButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.surfaceRaised,
    marginBottom: spacing.xs,
  },
  biometricText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: "800",
  },
  input: {
    width: "100%",
    minHeight: 48,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    color: colors.text,
    fontSize: 18,
    textAlign: "center",
    letterSpacing: 8,
  },
  errorText: {
    color: colors.expired,
    fontSize: 12,
    textAlign: "center",
  },
  actions: {
    width: "100%",
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  cancelButton: {
    flex: 1,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.control,
    backgroundColor: colors.surfaceRaised,
  },
  cancelText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  submitButton: {
    flex: 1,
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    borderRadius: radii.control,
    backgroundColor: colors.primary,
  },
  submitText: {
    color: colors.primaryText,
    fontSize: 13,
    fontWeight: "800",
  },
  disabled: {
    opacity: 0.6,
  },
  pressed: {
    opacity: 0.76,
  },
});
