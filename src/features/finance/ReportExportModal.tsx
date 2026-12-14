import { Ionicons } from "@expo/vector-icons";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Text } from "@/components/FontText";
import type { QouraData } from "@/domain/models";
import { useLocale } from "@/localization/LocaleProvider";
import { createReportPdfHtml } from "@/reports/reportDocuments";
import type { ReportPeriod, ReportType } from "@/reports/reportDocuments";
import { colors, radii, spacing } from "@/theme/tokens";

const periods: ReportPeriod[] = ["today", "month", "all"];
const periodMessages = {
  today: "periodToday",
  month: "periodMonth",
  all: "periodAll",
} as const;
const reportOptions: Array<{
  type: ReportType;
  title: "reportFinancialTitle" | "reportMembersTitle" | "reportAttendanceTitle";
  hint: "reportFinancialHint" | "reportMembersHint" | "reportAttendanceHint";
  icon: "stats-chart-outline" | "people-outline" | "calendar-outline";
}> = [
  {
    type: "financial",
    title: "reportFinancialTitle",
    hint: "reportFinancialHint",
    icon: "stats-chart-outline",
  },
  {
    type: "members",
    title: "reportMembersTitle",
    hint: "reportMembersHint",
    icon: "people-outline",
  },
  {
    type: "attendance",
    title: "reportAttendanceTitle",
    hint: "reportAttendanceHint",
    icon: "calendar-outline",
  },
];

interface ReportExportModalProps {
  visible: boolean;
  data: QouraData;
  dataReady: boolean;
  financialUnlocked: boolean;
  currentPeriod: ReportPeriod;
  onClose: () => void;
  onUnlockFinancial: () => void;
}

export function ReportExportModal({
  visible,
  data,
  dataReady,
  financialUnlocked,
  currentPeriod,
  onClose,
  onUnlockFinancial,
}: ReportExportModalProps) {
  const { direction, locale, t } = useLocale();
  const [period, setPeriod] = useState<ReportPeriod>(currentPeriod);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setPeriod(currentPeriod);
    }
  }, [currentPeriod, visible]);

  async function exportReport(type: ReportType) {
    if (!dataReady || busy) {
      return;
    }
    if (type === "financial" && !financialUnlocked) {
      onUnlockFinancial();
      return;
    }
    setBusy(type);
    try {
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert(t("reportExportTitle"), t("reportSharingUnavailable"));
        return;
      }

      const now = new Date();
      const options = { data, locale, period, type, t, now };
      const result = await Print.printToFileAsync({
        html: createReportPdfHtml(options),
        base64: false,
      });
      await Sharing.shareAsync(result.uri, {
        mimeType: "application/pdf",
        dialogTitle: t("reportShareTitle"),
        UTI: "com.adobe.pdf",
      });
    } catch (error) {
      console.error("Qoura report export failed.", error);
      Alert.alert(t("reportExportTitle"), t("reportExportFailed"));
    } finally {
      setBusy(null);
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
      <View style={styles.overlay}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("cancel")}
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <SafeAreaView style={styles.sheet}>
          <View style={[styles.header, { direction }]}>
            <View style={styles.headerIcon}>
              <Ionicons name="download-outline" size={21} color={colors.primary} />
            </View>
            <View style={styles.headerCopy}>
              <Text style={styles.title}>{t("reportExportTitle")}</Text>
              <Text style={styles.description}>{t("reportExportDescription")}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("cancel")}
              onPress={onClose}
              style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
            >
              <Ionicons name="close" size={19} color={colors.text} />
            </Pressable>
          </View>

          <ScrollView
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
          >
            <Text style={[styles.periodLabel, { writingDirection: direction }]}>
              {t("reportPeriod")}
            </Text>
            <View style={[styles.periods, { direction }]}>
              {periods.map((candidate) => (
                <Pressable
                  key={candidate}
                  accessibilityRole="button"
                  accessibilityState={{ selected: period === candidate }}
                  onPress={() => setPeriod(candidate)}
                  style={[
                    styles.periodButton,
                    period === candidate && styles.periodButtonSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.periodText,
                      period === candidate && styles.periodTextSelected,
                    ]}
                  >
                    {t(periodMessages[candidate])}
                  </Text>
                </Pressable>
              ))}
            </View>
            {!dataReady ? (
              <View style={styles.infoNotice}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.infoText}>{t("reportDataLoading")}</Text>
              </View>
            ) : null}

            {reportOptions.map((report) => {
              const isFinancialLocked =
                report.type === "financial" && !financialUnlocked;
              return (
                <View key={report.type} style={styles.reportCard}>
                  <View style={[styles.reportHeading, { direction }]}>
                    <View style={styles.reportIcon}>
                      <Ionicons
                        name={report.icon}
                        size={19}
                        color={colors.primary}
                      />
                    </View>
                    <View style={styles.reportCopy}>
                      <Text style={styles.reportTitle}>{t(report.title)}</Text>
                      <Text style={styles.reportHint}>{t(report.hint)}</Text>
                    </View>
                  </View>
                  {isFinancialLocked ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={onUnlockFinancial}
                      style={({ pressed }) => [
                        styles.unlockNotice,
                        { direction },
                        pressed && styles.pressed,
                      ]}
                    >
                      <Ionicons
                        name="lock-closed-outline"
                        size={16}
                        color={colors.primary}
                      />
                      <Text style={styles.unlockText}>
                        {t("reportUnlockFinancial")}
                      </Text>
                    </Pressable>
                  ) : null}
                  <View style={[styles.actions, { direction }]}>
                    <ExportButton
                      label={t("reportPdf")}
                      busy={busy === report.type}
                      disabled={
                        !dataReady ||
                        busy !== null ||
                        (report.type === "financial" && !financialUnlocked)
                      }
                      onPress={() => void exportReport(report.type)}
                    />
                  </View>
                </View>
              );
            })}
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

function ExportButton({
  label,
  busy,
  disabled,
  onPress,
}: {
  label: string;
  busy: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.exportButton,
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={colors.primary} />
      ) : (
        <Ionicons name="document-text-outline" size={17} color={colors.primary} />
      )}
      <Text style={styles.exportButtonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "center",
    padding: spacing.md,
    backgroundColor: "rgba(0,0,0,0.78)",
  },
  sheet: {
    width: "100%",
    maxHeight: "92%",
    maxWidth: 620,
    alignSelf: "center",
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  headerIcon: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.control,
    backgroundColor: colors.surface,
  },
  headerCopy: {
    flex: 1,
    gap: 2,
  },
  title: {
    color: colors.text,
    fontSize: 17,
    fontWeight: "800",
  },
  description: {
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 16,
  },
  closeButton: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
  },
  content: {
    padding: spacing.md,
    gap: spacing.md,
  },
  periodLabel: {
    color: colors.text,
    fontSize: 12,
    fontWeight: "700",
  },
  periods: {
    minHeight: 42,
    flexDirection: "row",
    gap: spacing.xs,
    padding: spacing.xs,
    borderRadius: radii.control,
    backgroundColor: colors.surface,
  },
  periodButton: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.control,
  },
  periodButtonSelected: {
    backgroundColor: colors.primary,
  },
  periodText: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "700",
  },
  periodTextSelected: {
    color: colors.primaryText,
  },
  infoNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radii.control,
    backgroundColor: colors.surface,
  },
  infoText: {
    color: colors.textMuted,
    fontSize: 11,
  },
  reportCard: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  reportHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  reportIcon: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.control,
    backgroundColor: colors.surfaceRaised,
  },
  reportCopy: {
    flex: 1,
    gap: 3,
  },
  reportTitle: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "800",
  },
  reportHint: {
    color: colors.textMuted,
    fontSize: 10,
    lineHeight: 15,
  },
  unlockNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    padding: spacing.sm,
    borderRadius: radii.control,
    backgroundColor: colors.surfaceRaised,
  },
  unlockText: {
    flex: 1,
    color: colors.primary,
    fontSize: 11,
    lineHeight: 16,
  },
  actions: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  exportButton: {
    flex: 1,
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.surfaceRaised,
  },
  exportButtonText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: "800",
  },
  disabled: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.74,
  },
});
