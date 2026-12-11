import { Ionicons } from "@expo/vector-icons";
import * as MediaLibrary from "expo-media-library/legacy";
import { useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import QRCode from "react-native-qrcode-svg";
import ViewShot from "react-native-view-shot";
import type { ViewShotRef } from "react-native-view-shot";
import { SafeAreaView } from "react-native-safe-area-context";
import { Text } from "@/components/FontText";
import type { Member } from "@/domain/models";
import { createMemberQrPayload } from "@/domain/qr/memberQr";
import { useLocale } from "@/localization/LocaleProvider";
import { colors, radii, spacing } from "@/theme/tokens";
import { CustomDialog } from "@/components/CustomDialog";
import { useAppDialog } from "@/components/useAppDialog";

interface MembershipQrCardProps {
  member: Member;
  gymName: string;
  statusLabel: string;
  statusColor: string;
  expiresAt: string;
}

export function MembershipQrCard({
  member,
  gymName,
  statusLabel,
  statusColor,
  expiresAt,
}: MembershipQrCardProps) {
  const { direction, t } = useLocale();
  const { width } = useWindowDimensions();
  const cardRef = useRef<ViewShotRef>(null);
  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving] = useState(false);
  const { dialogState, showDialog, hideDialog } = useAppDialog();
  const [successDialogVisible, setSuccessDialogVisible] = useState(false);
  const qrValue = createMemberQrPayload(member.id);
  const expandedQrSize = Math.min(width - spacing.xl * 2, 300);

  async function saveCardToGallery() {
    if (saving) {
      return;
    }
    setSaving(true);
    try {
      if (!(await MediaLibrary.isAvailableAsync())) {
        showDialog({ title: t("membershipCardTitle"), message: t("membershipCardGalleryUnavailable"), icon: "warning-outline" });
        return;
      }
      const uri = await cardRef.current?.capture();
      if (!uri) {
        showDialog({ title: t("membershipCardTitle"), message: t("membershipCardShareError"), icon: "warning-outline" });
        return;
      }
      const permission = await MediaLibrary.requestPermissionsAsync(true);
      if (!permission.granted) {
        showDialog({ title: t("membershipCardTitle"), message: t("membershipCardGalleryPermissionDenied"), icon: "warning-outline" });
        return;
      }
      await MediaLibrary.saveToLibraryAsync(uri);
      showDialog({ title: t("membershipCardTitle"), message: t("membershipCardSavedSuccess"), icon: "checkmark-circle-outline" });
    } catch (error) {
      console.error("Could not save the membership card image.", error);
      showDialog({ title: t("membershipCardTitle"), message: t("membershipCardShareError"), icon: "warning-outline" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { writingDirection: direction }]}>
        {t("membershipCardTitle")}
      </Text>
      <ViewShot ref={cardRef} style={styles.captureRoot}>
        <View style={styles.card}>
          <View style={[styles.brandRow, { direction }]}>
            <View style={styles.brandIcon}>
              <Ionicons name="barbell-outline" size={21} color={colors.primaryText} />
            </View>
            <View style={styles.brandText}>
              <Text style={styles.brandName}>Qoura</Text>
              <Text style={styles.gymName}>{gymName}</Text>
            </View>
            <Text style={styles.cardLabel}>{t("membershipCardLabel")}</Text>
          </View>

          <View style={styles.cardDivider} />
          <Text style={styles.memberName}>{member.name}</Text>
          <View style={[styles.memberDetails, { direction }]}>
            <View style={styles.detailBlock}>
              <Text style={styles.detailLabel}>{t("memberNumberLabel")}</Text>
              <Text style={styles.detailValue}>{member.memberNumber}</Text>
            </View>
            <View style={styles.detailBlock}>
              <Text style={styles.detailLabel}>{t("membershipStatus")}</Text>
              <Text style={[styles.detailValue, { color: statusColor }]}>
                {statusLabel}
              </Text>
            </View>
            <View style={styles.detailBlock}>
              <Text style={styles.detailLabel}>{t("expiresAt")}</Text>
              <Text style={styles.detailValue}>{expiresAt}</Text>
            </View>
          </View>

          <View style={styles.qrContainer}>
            <QRCode
              value={qrValue}
              size={192}
              color="#050B1A"
              backgroundColor="#FFFFFF"
              quietZone={8}
              ecl="M"
            />
          </View>
          <Text style={styles.qrCaption}>{t("membershipCardQrHint")}</Text>
        </View>
      </ViewShot>

      <View style={[styles.actions, { direction }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("saveCardImage")}
          disabled={saving}
          onPress={() => void saveCardToGallery()}
          style={({ pressed }) => [
            styles.shareButton,
            pressed && styles.pressed,
            saving && styles.disabledButton,
          ]}
        >
          {saving ? (
            <ActivityIndicator size="small" color={colors.primaryText} />
          ) : (
            <Ionicons name="download-outline" size={18} color={colors.primaryText} />
          )}
          <Text style={styles.shareButtonText}>{t("saveCardImage")}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("membershipCardEnlarge")}
          onPress={() => setExpanded(true)}
          style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
        >
          <Ionicons name="scan-outline" size={18} color={colors.primary} />
          <Text style={styles.secondaryButtonText}>{t("membershipCardEnlarge")}</Text>
        </Pressable>
      </View>

      <Modal
        visible={expanded}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setExpanded(false)}
      >
        <SafeAreaView edges={["top", "bottom"]} style={styles.modalSafeArea}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("cancel")}
            onPress={() => setExpanded(false)}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.modalContent}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("cancel")}
              onPress={() => setExpanded(false)}
              style={styles.closeButton}
            >
              <Ionicons name="close" size={22} color={colors.text} />
            </Pressable>
            <Text style={styles.modalTitle}>{t("membershipCardTitle")}</Text>
            <Text style={styles.modalMemberName}>{member.name}</Text>
            <View style={styles.expandedQrContainer}>
              <QRCode
                value={qrValue}
                size={expandedQrSize}
                color="#050B1A"
                backgroundColor="#FFFFFF"
                quietZone={12}
                ecl="M"
              />
            </View>
            <Text style={styles.modalMemberNumber}>
              {t("memberNumberLabel")}: {member.memberNumber}
            </Text>
          </View>
        </SafeAreaView>
      </Modal>

      <CustomDialog
        visible={dialogState.visible}
        title={dialogState.title}
        message={dialogState.message}
        icon={dialogState.icon}
        buttons={dialogState.buttons}
        onDismiss={hideDialog}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: spacing.sm,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 17,
    fontWeight: "800",
  },
  captureRoot: {
    width: "100%",
    maxWidth: 520,
    alignSelf: "center",
  },
  card: {
    width: "100%",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: `${colors.primary}99`,
    backgroundColor: "#061126",
  },
  brandRow: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  brandIcon: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 20,
    backgroundColor: colors.primary,
  },
  brandText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  brandName: {
    color: colors.primary,
    fontSize: 17,
    fontWeight: "900",
  },
  gymName: {
    color: colors.text,
    fontSize: 12,
  },
  cardLabel: {
    flexShrink: 1,
    color: colors.textMuted,
    fontSize: 10,
    textAlign: "right",
  },
  cardDivider: {
    width: "100%",
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
  memberName: {
    width: "100%",
    color: colors.text,
    fontSize: 20,
    fontWeight: "900",
    textAlign: "center",
  },
  memberDetails: {
    width: "100%",
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  detailBlock: {
    flex: 1,
    minWidth: 88,
    gap: 3,
  },
  detailLabel: {
    color: colors.textMuted,
    fontSize: 10,
  },
  detailValue: {
    color: colors.text,
    fontSize: 12,
    fontWeight: "800",
  },
  qrContainer: {
    padding: spacing.sm,
    borderRadius: radii.control,
    backgroundColor: "#FFFFFF",
  },
  qrCaption: {
    color: colors.textMuted,
    fontSize: 10,
    textAlign: "center",
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  secondaryButton: {
    flex: 1,
    minWidth: 120,
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  secondaryButtonText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: "800",
    textAlign: "center",
  },
  shareButton: {
    flex: 1,
    minWidth: 140,
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.control,
    backgroundColor: colors.primary,
  },
  shareButtonText: {
    color: colors.primaryText,
    fontSize: 12,
    fontWeight: "900",
    textAlign: "center",
  },
  disabledButton: {
    opacity: 0.65,
  },
  shareHint: {
    color: colors.textMuted,
    fontSize: 11,
    textAlign: "center",
  },
  pressed: {
    opacity: 0.76,
  },
  modalSafeArea: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.md,
    backgroundColor: "rgba(5, 11, 26, 0.96)",
  },
  modalContent: {
    width: "100%",
    maxWidth: 420,
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  closeButton: {
    alignSelf: "flex-end",
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceRaised,
  },
  modalTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "900",
    textAlign: "center",
  },
  modalMemberName: {
    color: colors.primary,
    fontSize: 16,
    fontWeight: "800",
    textAlign: "center",
  },
  expandedQrContainer: {
    maxWidth: "100%",
    padding: spacing.md,
    borderRadius: radii.control,
    backgroundColor: "#FFFFFF",
  },
  modalMemberNumber: {
    color: colors.textMuted,
    fontSize: 13,
    textAlign: "center",
  },
});
