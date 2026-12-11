import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { useNetInfo } from "@react-native-community/netinfo";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Text, TextInput } from "@/components/FontText";
import { ModalKeyboardView } from "@/components/ModalKeyboardView";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useGymData } from "@/data/GymDataProvider";
import { exportQouraBackup, importQouraBackup } from "@/backup/fileBackup";
import { MembershipPlanModal } from "@/features/settings/MembershipPlanModal";
import { CustomDialog } from "@/components/CustomDialog";
import { useAppDialog } from "@/components/useAppDialog";
import { useLocale } from "@/localization/LocaleProvider";
import type { Locale } from "@/localization/dashboardMessages";
import { formatNumber, toLatinDigits } from "@/localization/formatNumbers";
import {
  hasDashboardPin,
  isDashboardPinStorageAvailable,
  saveDashboardPin,
  verifyDashboardPin,
} from "@/security/dashboardPin";
import { newId } from "@/domain/ids";
import { colors, fontFamilies, radii, spacing } from "@/theme/tokens";
import { useResponsiveLayout } from "@/theme/useResponsiveLayout";
import type { MembershipPlan } from "@/domain/models";

type SettingsPinState = "loading" | "ready" | "unavailable";
export type SettingsPageKey =
  | "gym"
  | "plans"
  | "security"
  | "local"
  | "backup"
  | "developer"
  | "privacy"
  | "terms"
  | "about";

const settingsPageTitles = {
  gym: "gymSection",
  plans: "plansSection",
  security: "securitySection",
  local: "localSection",
  backup: "backupSection",
  developer: "developerInfo",
  privacy: "privacyPolicyTitle",
  terms: "termsOfUseTitle",
  about: "aboutTitle",
} as const;

export function SettingsPageScreen({ section }: { section: SettingsPageKey }) {
  const router = useRouter();
  const { direction, locale, setLocale, t } = useLocale();
  const { contentStyle } = useResponsiveLayout(960);
  const {
    data,
    isDataReady,
    storageError,
    replaceData,
    updateGym,
    addMembershipPlan,
    updateMembershipPlan,
  } = useGymData();
  const network = useNetInfo();
  const [gymName, setGymName] = useState(data.gym.name);
  const [currency, setCurrency] = useState(data.gym.currency);
  const [planModalVisible, setPlanModalVisible] = useState(false);
  const [editingPlan, setEditingPlan] = useState<MembershipPlan | null>(null);
  const [pinModalVisible, setPinModalVisible] = useState(false);
  const [pinState, setPinState] = useState<SettingsPinState>("loading");
  const [pinConfigured, setPinConfigured] = useState(false);
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [pinError, setPinError] = useState("");
  const [savingPin, setSavingPin] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [successDialogVisible, setSuccessDialogVisible] = useState(false);
  const { dialogState, showDialog, hideDialog } = useAppDialog();

  useEffect(() => {
    setGymName(data.gym.name);
    setCurrency(data.gym.currency);
  }, [data.gym.currency, data.gym.name]);

  useEffect(() => {
    let active = true;
    async function readPinStatus() {
      try {
        const available = await isDashboardPinStorageAvailable();
        if (!active) return;
        if (!available) {
          setPinState("unavailable");
          return;
        }
        setPinConfigured(await hasDashboardPin());
        setPinState("ready");
      } catch {
        if (active) {
          setPinState("unavailable");
        }
      }
    }
    void readPinStatus();
    return () => {
      active = false;
    };
  }, []);

  const isOffline =
    network.isConnected === false || network.isInternetReachable === false;

  function saveGymDetails() {
    const trimmedName = gymName.trim();
    const normalizedCurrency = currency.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(normalizedCurrency)) {
      showDialog({ title: t("gymSection"), message: t("currencyInvalid"), icon: "warning-outline" });
      return;
    }
    updateGym({
      ...data.gym,
      name: trimmedName || data.gym.name,
      currency: normalizedCurrency,
      updatedAt: new Date().toISOString(),
    });
    showDialog({ title: t("settingsTitle"), message: t("settingsSaved"), icon: "checkmark-circle-outline" });
  }

  function openPlanModal(plan: MembershipPlan | null = null) {
    setEditingPlan(plan);
    setPlanModalVisible(true);
  }

  function savePlan(name: string, durationDays: number, price: number) {
    const code: MembershipPlan["code"] =
      durationDays === 30
        ? "monthly"
        : durationDays === 90
          ? "quarterly"
          : durationDays === 365
            ? "yearly"
            : "custom";
    if (editingPlan) {
      updateMembershipPlan({
        ...editingPlan,
        name,
        durationDays,
        price,
        code,
        updatedAt: new Date().toISOString(),
      });
      return;
    }
    const timestamp = new Date().toISOString();
    addMembershipPlan({
      id: newId(),
      code,
      name,
      durationDays,
      price,
      isActive: true,
      updatedAt: timestamp,
      deletedAt: null,
    });
  }

  function togglePlan(plan: MembershipPlan) {
    updateMembershipPlan({ ...plan, isActive: !plan.isActive });
  }

  function openPinSettings() {
    if (pinState !== "ready") {
      showDialog({ title: t("securitySection"), message: t("pinStorageUnavailable"), icon: "warning-outline" });
      return;
    }
    setCurrentPin("");
    setNewPin("");
    setConfirmPin("");
    setPinError("");
    setPinModalVisible(true);
  }

  async function savePinSettings() {
    setPinError("");
    const normalizedNewPin = toLatinDigits(newPin).replace(/[^\d]/g, "");
    const normalizedConfirmPin = toLatinDigits(confirmPin).replace(/[^\d]/g, "");
    if (!/^\d{4}$/.test(normalizedNewPin)) {
      setPinError(t("pinSetupRequired"));
      return;
    }
    if (normalizedNewPin !== normalizedConfirmPin) {
      setPinError(t("pinMismatch"));
      return;
    }

    setSavingPin(true);
    try {
      if (pinConfigured) {
        const valid = await verifyDashboardPin(
          toLatinDigits(currentPin).replace(/[^\d]/g, ""),
        );
        if (!valid) {
          setPinError(t("currentPinIncorrect"));
          return;
        }
      }
      await saveDashboardPin(normalizedNewPin);
      setPinConfigured(true);
      setPinModalVisible(false);
      setSuccessDialogVisible(true);
    } catch (error) {
      setPinError(
        error instanceof Error ? error.message : t("secureStorageError"),
      );
    } finally {
      setSavingPin(false);
    }
  }

  async function exportBackup() {
    setBackupBusy(true);
    try {
      await exportQouraBackup(data);
      showDialog({ title: t("backupSection"), message: t("backupExported"), icon: "checkmark-circle-outline" });
    } catch (error) {
      showDialog({
        title: t("backupSection"),
        message: t("backupError", {
          error: error instanceof Error ? error.message : "Unknown error",
        }),
        icon: "warning-outline",
      });
    } finally {
      setBackupBusy(false);
    }
  }

  async function restoreBackup() {
    setBackupBusy(true);
    try {
      const restored = await importQouraBackup();
      if (restored) {
        replaceData(restored);
        showDialog({ title: t("backupSection"), message: t("backupRestored"), icon: "checkmark-circle-outline" });
      }
    } catch (error) {
      showDialog({
        title: t("backupSection"),
        message: t("backupError", {
          error: error instanceof Error ? error.message : "Unknown error",
        }),
        icon: "warning-outline",
      });
    } finally {
      setBackupBusy(false);
    }
  }

  function confirmRestore() {
    showDialog({
      title: t("restoreBackup"),
      message: t("confirmRestore"),
      icon: "alert-circle-outline",
      buttons: [
        { text: t("cancel"), style: "cancel" },
        {
          text: t("restoreBackup"),
          style: "destructive",
          onPress: () => void restoreBackup(),
        },
      ],
    });
  }

  function changeLanguage(nextLocale: Locale) {
    setLocale(nextLocale);
  }

  async function openDeveloperLink(url: string, title: string) {
    try {
      await Linking.openURL(url);
    } catch (error) {
      showDialog({
        title,
        message: error instanceof Error ? error.message : "Could not open link",
        icon: "warning-outline",
      });
    }
  }

  return (
    <SafeAreaView edges={["top", "bottom"]} style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={[styles.content, contentStyle, { direction }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.header, { direction }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("back")}
            onPress={() =>
              router.canGoBack()
                ? router.back()
                : router.replace("/(tabs)/settings")
            }
            style={({ pressed }) => [styles.headerBackButton, pressed && styles.pressed]}
          >
            <Ionicons
              name={direction === "rtl" ? "arrow-forward" : "arrow-back"}
              size={20}
              color={colors.text}
            />
          </Pressable>
          <View style={styles.headerCopy}>
            <Text style={styles.title}>{t(settingsPageTitles[section])}</Text>
            <Text style={[styles.localText, isOffline && styles.offlineText]}>
              {isOffline ? t("offlineTitle") : t("local")}
            </Text>
          </View>
        </View>

        {storageError ? (
          <View style={styles.errorBanner}>
            <Ionicons name="warning-outline" size={18} color={colors.expired} />
            <Text style={styles.errorBannerText}>
              {t("localStorageError", { error: storageError })}
            </Text>
          </View>
        ) : null}

        {section === "gym" ? <SettingsSection title={t("gymSection")}>
          <Text style={styles.fieldLabel}>{t("gymName")}</Text>
          <TextInput
            accessibilityLabel={t("gymName")}
            value={gymName}
            onChangeText={setGymName}
            style={[styles.input, { textAlign: direction === "rtl" ? "right" : "left" }]}
          />
          <Text style={styles.fieldLabel}>{t("currencyCode")}</Text>
          <TextInput
            accessibilityLabel={t("currencyCode")}
            value={currency}
            onChangeText={(value) => setCurrency(value.toUpperCase().slice(0, 3))}
            autoCapitalize="characters"
            maxLength={3}
            style={[styles.input, styles.ltrInput]}
          />
          <PrimaryButton icon="save-outline" label={t("saveChanges")} onPress={saveGymDetails} />
        </SettingsSection> : null}

        {section === "plans" ? <SettingsSection title={t("plansSection")} actionLabel={t("addPlan")} onAction={() => openPlanModal()}>
          {data.membershipPlans.map((plan) => (
            <View key={plan.id} style={[styles.planRow, { direction }]}>
              <View style={styles.planInfo}>
                <Text style={styles.planName}>{plan.name}</Text>
                <Text style={styles.planMeta}>
                  {formatNumber(plan.durationDays)} · {formatNumber(plan.price)} {data.gym.currency}
                </Text>
                <Text style={[styles.planState, plan.isActive ? styles.activeText : styles.inactiveText]}>
                  {plan.isActive ? t("planStatusActive") : t("planStatusInactive")}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("editPlan")}
                onPress={() => openPlanModal(plan)}
                hitSlop={8}
                style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
              >
                <Ionicons name="create-outline" size={19} color={colors.primary} />
              </Pressable>
              <Pressable
                accessibilityRole="switch"
                accessibilityState={{ checked: plan.isActive }}
                accessibilityLabel={plan.isActive ? t("planStatusActive") : t("planStatusInactive")}
                onPress={() => togglePlan(plan)}
                style={[
                  styles.toggle,
                  plan.isActive && styles.toggleActive,
                ]}
              >
                <View style={[styles.toggleThumb, plan.isActive && styles.toggleThumbActive]} />
              </Pressable>
            </View>
          ))}
          {data.membershipPlans.length === 0 ? (
            <Text style={styles.mutedText}>{t("selectMembershipPlan")}</Text>
          ) : null}
        </SettingsSection> : null}

        {section === "security" ? <SettingsSection title={t("securitySection")}>
          <View style={[styles.statusLine, { direction }]}>
            <Ionicons
              name={pinConfigured ? "shield-checkmark-outline" : "shield-outline"}
              size={20}
              color={pinConfigured ? colors.active : colors.expiring}
            />
            <Text style={styles.statusLineText}>
              {pinConfigured ? t("pinConfigured") : t("pinNotConfigured")}
            </Text>
            <PrimaryButton
              icon="key-outline"
              label={t("managePin")}
              onPress={openPinSettings}
              compact
            />
          </View>
        </SettingsSection> : null}

        {section === "local" ? <SettingsSection title={t("localSection")}>
          <Text style={styles.fieldLabel}>{t("languageLabel")}</Text>
          <View style={[styles.languageRow, { direction }]}>
            <LanguageButton
              label={t("arabic")}
              selected={locale === "ar"}
              onPress={() => changeLanguage("ar")}
            />
            <LanguageButton
              label={t("english")}
              selected={locale === "en"}
              onPress={() => changeLanguage("en")}
            />
          </View>
          <View style={[styles.infoRow, { direction }]}>
            <Text style={styles.infoLabel}>{t("numberSystemLabel")}</Text>
            <Text style={styles.infoValue}>{t("latinDigits")}</Text>
          </View>
          <View style={[styles.infoRow, { direction }]}>
            <Text style={styles.infoLabel}>{t("local")}</Text>
            <Ionicons name="phone-portrait-outline" size={18} color={colors.active} />
          </View>
          <Text style={styles.helperText}>{t("offlineReady")}</Text>
        </SettingsSection> : null}

        {section === "backup" ? <SettingsSection title={t("backupSection")}>
          <Text style={styles.helperText}>{t("offlineReady")}</Text>
          <Text style={styles.legalSubheading}>{t("localBackupSection")}</Text>
          <Text style={styles.helperText}>{t("localBackupHint")}</Text>
          <PrimaryButton
            icon="share-outline"
            label={t("exportBackup")}
            onPress={() => void exportBackup()}
            disabled={backupBusy || !isDataReady}
            loading={backupBusy}
          />
          <SecondaryButton
            icon="download-outline"
            label={t("restoreBackup")}
            onPress={confirmRestore}
            disabled={backupBusy || !isDataReady}
          />
        </SettingsSection> : null}

        {section === "developer" ? <SettingsSection title={t("developerInfo")}>
          <View style={[styles.developerIdentity, { direction }]}>
            <View style={styles.developerAvatar}>
              <Ionicons name="person-outline" size={20} color={colors.primary} />
            </View>
            <View style={styles.developerCopy}>
              <Text style={styles.developerName}>Mohamed Koura</Text>
              <Text style={styles.developerHandle}>qoura.x</Text>
              <Text style={styles.developerPhone}>01145237482</Text>
            </View>
          </View>
          <View style={[styles.developerActionRow, { direction }]}>
            <DeveloperAction
              icon="logo-whatsapp"
              label={t("developerWhatsapp")}
              color={colors.active}
              onPress={() => void openDeveloperLink("https://wa.me/201145237482", t("developerWhatsapp"))}
            />
            <DeveloperAction
              icon="logo-instagram"
              label={t("developerInstagram")}
              color={colors.primary}
              onPress={() => void openDeveloperLink("https://instagram.com/qoura.x", t("developerInstagram"))}
            />
            <DeveloperAction
              icon="musical-notes-outline"
              label={t("developerTiktok")}
              color={colors.text}
              onPress={() => void openDeveloperLink("https://www.tiktok.com/@qoura.x", t("developerTiktok"))}
            />
          </View>
          <Text style={styles.developerEmail}>mohmedkoura514@gmail.com</Text>
        </SettingsSection> : null}

        {section === "privacy" ? <SettingsSection title={t("privacyPolicyTitle")}>
          <LegalInfoBlock
            title={t("privacyLocalTitle")}
            body={t("privacyLocalBody")}
            direction={direction}
          />
          <Text style={styles.legalSubheading}>{t("privacyPermissionsTitle")}</Text>
          <LegalInfoBlock
            title={t("cameraPermissionTitle")}
            body={t("privacyCameraBody")}
            direction={direction}
          />
          <LegalInfoBlock
            title={t("notifications")}
            body={t("privacyNotificationsBody")}
            direction={direction}
          />
          <LegalInfoBlock
            title={t("backupSection")}
            body={t("privacyFilesBody")}
            direction={direction}
          />
          <LegalInfoBlock
            title={t("membershipCardTitle")}
            body={t("privacyPhotosBody")}
            direction={direction}
          />
          <LegalInfoBlock
            title={t("privacyDeletionTitle")}
            body={t("privacyDeletionBody")}
            direction={direction}
          />
          <LegalInfoBlock
            title={t("privacySupportTitle")}
            body={t("privacySupportBody")}
            direction={direction}
          />
        </SettingsSection> : null}

        {section === "terms" ? <SettingsSection title={t("termsOfUseTitle")}>
          <LegalInfoBlock
            title={t("termsUseTitle")}
            body={t("termsUseBody")}
            direction={direction}
          />
          <LegalInfoBlock
            title={t("termsAccuracyTitle")}
            body={t("termsAccuracyBody")}
            direction={direction}
          />
          <LegalInfoBlock
            title={t("termsBackupTitle")}
            body={t("termsBackupBody")}
            direction={direction}
          />
          <LegalInfoBlock
            title={t("termsOwnershipTitle")}
            body={t("termsOwnershipBody")}
            direction={direction}
          />
          <LegalInfoBlock
            title={t("termsAvailabilityTitle")}
            body={t("termsAvailabilityBody")}
            direction={direction}
          />
        </SettingsSection> : null}

        {section === "about" ? <SettingsSection title={t("aboutTitle")}>
          <View style={[styles.aboutIdentity, { direction }]}>
            <Image
              accessibilityLabel={t("brandName")}
              source={require("../../../Symbol Only.png")}
              resizeMode="contain"
              style={styles.aboutLogo}
            />
            <View style={styles.aboutCopy}>
              <Text style={styles.aboutName}>Qoura</Text>
              <Text style={styles.aboutVersion}>
                {t("aboutVersion", {
                  version: Constants.expoConfig?.version ?? "1.0.0",
                })}
              </Text>
            </View>
          </View>
          <Text style={[styles.aboutSummary, { writingDirection: direction }]}>
            {t("aboutSummary")}
          </Text>
          <LegalInfoBlock
            title={t("aboutSupportTitle")}
            body="Mohamed Koura"
            direction={direction}
          />
          <View style={[styles.aboutContactRow, { direction }]}>
            <Text style={styles.aboutContactLabel}>{t("aboutPhoneLabel")}</Text>
            <Text style={styles.developerPhone}>01145237482</Text>
          </View>
          <View style={[styles.aboutContactRow, { direction }]}>
            <Text style={styles.aboutContactLabel}>{t("aboutEmailLabel")}</Text>
            <Text style={styles.developerEmail}>mohmedkoura514@gmail.com</Text>
          </View>
        </SettingsSection> : null}
      </ScrollView>

      <MembershipPlanModal
        visible={section === "plans" && planModalVisible}
        plan={editingPlan}
        onClose={() => {
          setPlanModalVisible(false);
          setEditingPlan(null);
        }}
        onSave={savePlan}
      />
      <PinSettingsModal
        visible={section === "security" && pinModalVisible}
        configured={pinConfigured}
        state={pinState}
        currentPin={currentPin}
        newPin={newPin}
        confirmPin={confirmPin}
        error={pinError}
        saving={savingPin}
        onCurrentPinChange={setCurrentPin}
        onNewPinChange={setNewPin}
        onConfirmPinChange={setConfirmPin}
        onClose={() => setPinModalVisible(false)}
        onSubmit={() => void savePinSettings()}
      />
      <CustomDialog
        visible={successDialogVisible}
        title={t("securitySection")}
        message={t("pinSaved")}
        icon="shield-checkmark-outline"
        buttons={[{ text: t("cancel"), style: "default" }]}
        onDismiss={() => setSuccessDialogVisible(false)}
      />
      <CustomDialog
        visible={dialogState.visible}
        title={dialogState.title}
        message={dialogState.message}
        icon={dialogState.icon}
        buttons={dialogState.buttons}
        onDismiss={hideDialog}
      />
    </SafeAreaView>
  );
}

interface PinSettingsModalProps {
  visible: boolean;
  configured: boolean;
  state: SettingsPinState;
  currentPin: string;
  newPin: string;
  confirmPin: string;
  error: string;
  saving: boolean;
  onCurrentPinChange: (value: string) => void;
  onNewPinChange: (value: string) => void;
  onConfirmPinChange: (value: string) => void;
  onClose: () => void;
  onSubmit: () => void;
}

function PinSettingsModal({
  visible,
  configured,
  state,
  currentPin,
  newPin,
  confirmPin,
  error,
  saving,
  onCurrentPinChange,
  onNewPinChange,
  onConfirmPinChange,
  onClose,
  onSubmit,
}: PinSettingsModalProps) {
  const { direction, t } = useLocale();
  function digitsOnly(value: string) {
    return toLatinDigits(value).replace(/[^\d]/g, "").slice(0, 4);
  }
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <ModalKeyboardView style={styles.pinOverlay}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("cancel")}
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <View style={[styles.pinCard, { direction }]}>
          <View style={styles.pinIcon}>
            <Ionicons name="key-outline" size={24} color={colors.primary} />
          </View>
          <Text style={styles.pinTitle}>{t("managePin")}</Text>
          {state === "unavailable" ? (
            <Text style={styles.errorText}>{t("pinStorageUnavailable")}</Text>
          ) : null}
          {state === "ready" ? (
            <>
              {configured ? (
                <PinField
                  label={t("currentPin")}
                  value={currentPin}
                  onChangeText={(value) => onCurrentPinChange(digitsOnly(value))}
                  secureTextEntry
                />
              ) : null}
              <PinField
                label={t("newPin")}
                value={newPin}
                onChangeText={(value) => onNewPinChange(digitsOnly(value))}
                secureTextEntry
              />
              <PinField
                label={t("confirmPin")}
                value={confirmPin}
                onChangeText={(value) => onConfirmPinChange(digitsOnly(value))}
                secureTextEntry
              />
            </>
          ) : null}
          {error ? (
            <Text accessibilityRole="alert" style={styles.errorText}>
              {error}
            </Text>
          ) : null}
          <View style={styles.pinActions}>
            <Pressable
              accessibilityRole="button"
              onPress={onClose}
              style={({ pressed }) => [styles.pinCancel, pressed && styles.pressed]}
            >
              <Text style={styles.pinCancelText}>{t("cancel")}</Text>
            </Pressable>
            {state === "ready" ? (
              <Pressable
                accessibilityRole="button"
                onPress={onSubmit}
                disabled={saving}
                style={({ pressed }) => [
                  styles.pinSubmit,
                  saving && styles.disabledButton,
                  pressed && styles.pressed,
                ]}
              >
                {saving ? <ActivityIndicator color={colors.primaryText} /> : null}
                <Text style={styles.pinSubmitText}>{t("savePin")}</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </ModalKeyboardView>
    </Modal>
  );
}

function PinField({
  label,
  value,
  onChangeText,
  secureTextEntry,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  secureTextEntry: boolean;
}) {
  const { t } = useLocale();
  return (
    <TextInput
      accessibilityLabel={label}
      value={value}
      onChangeText={onChangeText}
      placeholder={label || t("pin")}
      placeholderTextColor={colors.textMuted}
      keyboardType="number-pad"
      secureTextEntry={secureTextEntry}
      maxLength={4}
      style={styles.pinInput}
    />
  );
}

interface SettingsSectionProps {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  children: React.ReactNode;
}

function SettingsSection({ title, actionLabel, onAction, children }: SettingsSectionProps) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {actionLabel && onAction ? (
          <Pressable accessibilityRole="button" onPress={onAction} hitSlop={8}>
            <Text style={styles.sectionAction}>{actionLabel}</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

function LegalInfoBlock({
  title,
  body,
  direction,
}: {
  title: string;
  body: string;
  direction: "rtl" | "ltr";
}) {
  return (
    <View style={styles.legalBlock}>
      <Text style={[styles.legalBlockTitle, { writingDirection: direction }]}>
        {title}
      </Text>
      <Text style={[styles.legalBlockBody, { writingDirection: direction }]}>
        {body}
      </Text>
    </View>
  );
}

interface PrimaryButtonProps {
  icon: "save-outline" | "share-outline" | "key-outline";
  label: string;
  onPress: () => void;
  compact?: boolean;
  disabled?: boolean;
  loading?: boolean;
}

function PrimaryButton({
  icon,
  label,
  onPress,
  compact = false,
  disabled = false,
  loading = false,
}: PrimaryButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.primaryButton,
        compact && styles.compactButton,
        disabled && styles.disabledButton,
        pressed && styles.pressed,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={colors.primaryText} />
      ) : (
        <Ionicons name={icon} size={17} color={colors.primaryText} />
      )}
      <Text style={styles.primaryButtonText}>{label}</Text>
    </Pressable>
  );
}

function SecondaryButton({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: "download-outline";
  label: string;
  onPress: () => void;
  disabled: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.secondaryButton,
        disabled && styles.disabledButton,
        pressed && styles.pressed,
      ]}
    >
      <Ionicons name={icon} size={18} color={colors.primary} />
      <Text style={styles.secondaryButtonText}>{label}</Text>
    </Pressable>
  );
}

function LanguageButton({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.languageButton, selected && styles.languageButtonSelected]}
    >
      <Text style={[styles.languageText, selected && styles.languageTextSelected]}>
        {label}
      </Text>
    </Pressable>
  );
}

function DeveloperAction({
  icon,
  label,
  color,
  onPress,
}: {
  icon: "logo-whatsapp" | "logo-instagram" | "musical-notes-outline";
  label: string;
  color: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.developerAction, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={16} color={color} />
      <Text style={[styles.developerActionText, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#050B1A",
  },
  content: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: 110,
    gap: spacing.md,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  headerBackButton: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceRaised,
  },
  headerCopy: {
    gap: 2,
  },
  title: {
    color: colors.text,
    fontSize: 24,
    fontFamily: fontFamilies.heading,
  },
  localText: {
    color: colors.active,
    fontSize: 11,
    fontWeight: "700",
  },
  offlineText: {
    color: colors.expiring,
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.control,
    backgroundColor: "#3A2028",
  },
  errorBannerText: {
    flex: 1,
    color: colors.expired,
    fontSize: 12,
  },
  section: {
    gap: spacing.sm,
  },
  sectionHeader: {
    minHeight: 34,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "800",
  },
  sectionAction: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: "800",
  },
  sectionBody: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  fieldLabel: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: "700",
  },
  input: {
    minHeight: 46,
    paddingHorizontal: spacing.md,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
    color: colors.text,
    fontSize: 14,
  },
  ltrInput: {
    writingDirection: "ltr",
    textAlign: "left",
  },
  planRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  planInfo: {
    flex: 1,
    gap: 2,
  },
  planName: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  planMeta: {
    color: colors.textMuted,
    fontSize: 11,
    writingDirection: "ltr",
  },
  planState: {
    fontSize: 10,
    fontWeight: "700",
  },
  activeText: {
    color: colors.active,
  },
  inactiveText: {
    color: colors.textMuted,
  },
  iconButton: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceRaised,
  },
  toggle: {
    width: 42,
    height: 24,
    justifyContent: "center",
    paddingHorizontal: 3,
    borderRadius: radii.pill,
    backgroundColor: colors.border,
  },
  toggleActive: {
    backgroundColor: colors.active,
  },
  toggleThumb: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.text,
  },
  toggleThumbActive: {
    alignSelf: "flex-end",
  },
  statusLine: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.sm,
  },
  statusLineText: {
    flex: 1,
    color: colors.text,
    fontSize: 12,
    fontWeight: "700",
  },
  helperText: {
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 17,
  },
  errorText: {
    color: colors.expired,
    fontSize: 12,
  },
  languageRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  languageButton: {
    flex: 1,
    minHeight: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.control,
    backgroundColor: colors.surfaceRaised,
  },
  languageButtonSelected: {
    borderWidth: 1,
    borderColor: colors.primary,
  },
  languageText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: "700",
  },
  languageTextSelected: {
    color: colors.primary,
  },
  infoRow: {
    minHeight: 34,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
  },
  infoLabel: {
    color: colors.textMuted,
    fontSize: 12,
  },
  infoValue: {
    color: colors.text,
    fontSize: 12,
    fontWeight: "800",
    writingDirection: "ltr",
  },
  primaryButton: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radii.control,
    backgroundColor: colors.primary,
  },
  compactButton: {
    minHeight: 38,
    paddingHorizontal: spacing.sm,
  },
  primaryButtonText: {
    color: colors.primaryText,
    fontSize: 12,
    fontWeight: "800",
    textAlign: "center",
  },
  secondaryButton: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.surfaceRaised,
  },
  secondaryButtonText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: "800",
  },
  disabledButton: {
    opacity: 0.5,
  },
  developerIdentity: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingBottom: spacing.xs,
  },
  developerAvatar: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  developerCopy: {
    flex: 1,
    gap: 2,
  },
  developerName: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "800",
    writingDirection: "ltr",
    textAlign: "left",
  },
  developerHandle: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: "700",
    writingDirection: "ltr",
    textAlign: "left",
  },
  developerPhone: {
    color: colors.textMuted,
    fontSize: 11,
    writingDirection: "ltr",
    textAlign: "left",
  },
  developerEmail: {
    color: colors.textMuted,
    fontSize: 11,
    textAlign: "center",
    writingDirection: "ltr",
  },
  developerActionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  developerAction: {
    flexGrow: 1,
    flexBasis: "30%",
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
  },
  developerActionText: {
    fontSize: 11,
    fontWeight: "800",
    textAlign: "center",
  },
  legalSubheading: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: "800",
  },
  legalBlock: {
    gap: spacing.xs,
    paddingBottom: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  legalBlockTitle: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "800",
  },
  legalBlockBody: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 20,
  },
  aboutIdentity: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.md,
  },
  aboutLogo: {
    width: 56,
    height: 56,
  },
  aboutCopy: {
    gap: spacing.xs,
  },
  aboutName: {
    color: colors.text,
    fontSize: 20,
    fontFamily: fontFamilies.heading,
  },
  aboutVersion: {
    color: colors.primary,
    fontSize: 12,
    writingDirection: "ltr",
  },
  aboutSummary: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 21,
  },
  aboutContactRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    minHeight: 30,
  },
  aboutContactLabel: {
    color: colors.textMuted,
    fontSize: 12,
  },
  mutedText: {
    color: colors.textMuted,
    fontSize: 12,
  },
  pinOverlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.lg,
    backgroundColor: "rgba(0,0,0,0.72)",
  },
  pinCard: {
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
  pinIcon: {
    width: 54,
    height: 54,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 27,
    backgroundColor: colors.surfaceRaised,
  },
  pinTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "800",
  },
  pinInput: {
    width: "100%",
    minHeight: 46,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    color: colors.text,
    fontSize: 17,
    textAlign: "center",
    letterSpacing: 7,
  },
  pinActions: {
    width: "100%",
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  pinCancel: {
    flex: 1,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.control,
    backgroundColor: colors.surfaceRaised,
  },
  pinCancelText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  pinSubmit: {
    flex: 1,
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    borderRadius: radii.control,
    backgroundColor: colors.primary,
  },
  pinSubmitText: {
    color: colors.primaryText,
    fontSize: 13,
    fontWeight: "800",
  },
  pressed: {
    opacity: 0.72,
  },
});
