import { CameraView, useCameraPermissions } from "expo-camera";
import type { BarcodeScanningResult } from "expo-camera";
import { Ionicons } from "@expo/vector-icons";
import { Stack, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Text, TextInput } from "@/components/FontText";
import { SafeAreaView } from "react-native-safe-area-context";
import { useGymData } from "@/data/GymDataProvider";
import { registerAttendance } from "@/domain/calculations/attendance";
import { newId } from "@/domain/ids";
import { parseMemberQrPayload } from "@/domain/qr/memberQr";
import { unfreezeSubscription } from "@/domain/calculations/freezing";
import type { AttendanceRecord, Member } from "@/domain/models";
import {
  buildMemberListItems,
  filterAndSortMembers,
  getMemberDetail,
  getMemberStatusColor,
  getMemberStatusLabel,
} from "@/features/members/memberList";
import type { MemberListItem } from "@/features/members/memberList";
import { useLocale } from "@/localization/LocaleProvider";
import { formatNumber, toLatinDigits } from "@/localization/formatNumbers";
import { colors, fontFamilies, radii, spacing } from "@/theme/tokens";
import { useResponsiveLayout } from "@/theme/useResponsiveLayout";

type CameraFacing = "back" | "front";
type CheckInFeedback =
  | { kind: "success"; at: string }
  | { kind: "error"; message: string }
  | null;
type RegistrationPreview =
  | ReturnType<typeof registerAttendance>
  | { status: "error"; message: string }
  | null;

export default function AttendanceScanScreen() {
  const router = useRouter();
  const { direction, locale, t } = useLocale();
  const { width, contentStyle } = useResponsiveLayout(900);
  const {
    data,
    addAttendance,
    updateSubscription,
  } = useGymData();
  const [permission, requestPermission] = useCameraPermissions();
  const [cameraAvailable, setCameraAvailable] = useState<boolean | null>(null);
  const [cameraError, setCameraError] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [flashOn, setFlashOn] = useState(false);
  const [facing, setFacing] = useState<CameraFacing>("back");
  const [scanEnabled, setScanEnabled] = useState(true);
  const scanLock = useRef(false);
  const [search, setSearch] = useState("");
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [selectionSource, setSelectionSource] = useState<"qr" | "manual">("manual");
  const [feedback, setFeedback] = useState<CheckInFeedback>(null);
  const now = new Date();
  const dateLocale = locale === "ar" ? "ar-EG-u-nu-latn" : "en-US";

  const memberItems = useMemo(() => buildMemberListItems(data, now), [data]);
  const selectedItem =
    memberItems.find((item) => item.member.id === selectedMemberId) ?? null;
  const matches = useMemo(
    () =>
      search.trim()
        ? filterAndSortMembers(memberItems, search, "all", "newest", locale, t).slice(0, 5)
        : [],
    [locale, memberItems, search, t],
  );
  const todayKey = now.toISOString().slice(0, 10);
  const todayRecords = useMemo(
    () =>
      data.attendance
        .filter((record) => !record.deletedAt)
        .filter((record) => record.checkedInAt.slice(0, 10) === todayKey)
        .sort((left, right) => Date.parse(right.checkedInAt) - Date.parse(left.checkedInAt)),
    [data.attendance, todayKey],
  );
  const memberById = useMemo(
    () => new Map(data.members.map((member) => [member.id, member])),
    [data.members],
  );
  const statusByMemberId = useMemo(
    () => new Map(memberItems.map((item) => [item.member.id, item])),
    [memberItems],
  );

  const registrationPreview: RegistrationPreview = useMemo(() => {
    if (!selectedItem) {
      return null;
    }
    try {
      return registerAttendance(
        data.attendance,
        {
          id: "attendance-preview",
          memberId: selectedItem.member.id,
          source: selectionSource,
        },
        new Date(),
      );
    } catch (error) {
      return {
        status: "error",
        message: error instanceof Error ? error.message : t("checkInError"),
      };
    }
  }, [data.attendance, selectedItem, selectionSource, t]);

  useEffect(() => {
    let active = true;
    if (Platform.OS !== "web") {
      setCameraAvailable(true);
      return () => {
        active = false;
      };
    }
    void CameraView.isAvailableAsync()
      .then((available) => {
        if (active) {
          setCameraAvailable(available);
        }
      })
      .catch(() => {
        if (active) {
          setCameraAvailable(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  function formatTime(value: string): string {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) {
      return "—";
    }
    return new Intl.DateTimeFormat(dateLocale, {
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  }

  function formatDateTime(value: string): string {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) {
      return "—";
    }
    return new Intl.DateTimeFormat(dateLocale, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  }

  function selectMember(member: Member, source: "qr" | "manual") {
    setSelectedMemberId(member.id);
    setSelectionSource(source);
    setFeedback(null);
    setSearch("");
  }

  function resolveQrMember(value: string): Member | null {
    const memberId = parseMemberQrPayload(value);
    let lookup = memberId ?? value.trim();
    if (!memberId) {
      try {
        const parsed: unknown = JSON.parse(lookup);
        if (parsed && typeof parsed === "object") {
          const qr = parsed as Record<string, unknown>;
          if (typeof qr.memberId === "string") {
            lookup = qr.memberId;
          } else if (typeof qr.memberNumber === "string") {
            lookup = qr.memberNumber;
          }
        }
      } catch {
        // Plain text QR payloads are member IDs or membership numbers.
      }
    }
    const normalized = toLatinDigits(lookup);
    return (
      data.members.find(
        (member) =>
          !member.archivedAt &&
          (member.id === lookup || toLatinDigits(member.memberNumber) === normalized),
      ) ?? null
    );
  }

  function handleBarcodeScanned(result: BarcodeScanningResult) {
    if (scanLock.current || !scanEnabled) {
      return;
    }
    scanLock.current = true;
    setScanEnabled(false);
    const member = resolveQrMember(result.data);
    if (!member) {
      Alert.alert(t("scanTitle"), t("scanInvalidQr"));
      return;
    }
    selectMember(member, "qr");
  }

  async function enableCamera() {
    try {
      const response = await requestPermission();
      if (!response.granted) {
        setCameraError(false);
      }
    } catch {
      setCameraError(true);
    }
  }

  function scanNext() {
    scanLock.current = false;
    setScanEnabled(true);
    setSelectedMemberId(null);
    setFeedback(null);
  }

  function registerSelectedMember() {
    if (!selectedItem) {
      return;
    }
    if (
      selectedItem.status === "expired" ||
      selectedItem.status === "frozen"
    ) {
      setFeedback({ kind: "error", message: t("checkInMembershipBlocked") });
      return;
    }
    try {
      const result = registerAttendance(
        data.attendance,
        {
          id: newId(),
          memberId: selectedItem.member.id,
          source: selectionSource,
        },
        new Date(),
      );
      if (result.status === "duplicate") {
        setFeedback({
          kind: "error",
          message: t("checkInDuplicate", {
            lastTime: formatTime(result.lastCheckIn.checkedInAt),
            nextTime: formatTime(result.nextAllowedAt),
          }),
        });
        return;
      }
      addAttendance(result.record);
      setFeedback({ kind: "success", at: result.record.checkedInAt });
    } catch (error) {
      setFeedback({
        kind: "error",
        message: error instanceof Error ? error.message : t("checkInError"),
      });
    }
  }

  function openMemberProfile(item: MemberListItem) {
    router.push({ pathname: "/members/[memberId]", params: { memberId: item.member.id } });
  }

  function resumeSubscription(item: MemberListItem) {
    if (!item.subscription || item.status !== "frozen") {
      return;
    }
    try {
      updateSubscription(
        unfreezeSubscription(
          item.subscription,
          new Date(),
          data.settings.reminderDaysBeforeExpiry,
        ),
      );
    } catch (error) {
      Alert.alert(
        t("resumeForCheckIn"),
        error instanceof Error ? error.message : t("checkInError"),
      );
    }
  }



  const duplicateInfo =
    registrationPreview && registrationPreview.status === "duplicate"
      ? registrationPreview
      : null;
  const membershipBlocked =
    selectedItem?.status === "expired" || selectedItem?.status === "frozen";
  const cameraCanRender =
    cameraAvailable !== false && permission?.granted === true && !cameraError;

  return (
    <>
      <Stack.Screen
        options={{
          animation: "fade",
          animationDuration: 180,
          presentation: "card",
          contentStyle: { backgroundColor: "#050B1A", direction },
        }}
      />
      <SafeAreaView edges={["top", "bottom"]} style={styles.safeArea}>
        <ScrollView
          contentContainerStyle={[styles.content, contentStyle]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
        <View style={[styles.header, { direction }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("cancel")}
            onPress={() => router.back()}
            style={styles.backButton}
          >
            <Ionicons
              name={direction === "rtl" ? "arrow-forward" : "arrow-back"}
              size={22}
              color={colors.text}
            />
          </Pressable>
          <View style={styles.headerText}>
            <Text style={styles.title}>{t("scanTitle")}</Text>
            <Text style={styles.subtitle}>{t("scanInstruction")}</Text>
          </View>
          <View style={styles.localBadge}>
            <View style={styles.localDot} />
            <Text style={styles.localText}>{t("local")}</Text>
          </View>
        </View>

        <View style={styles.cameraCard}>
          <View
            style={[
              styles.cameraFrame,
              { height: Math.min(360, Math.max(210, width * 0.68)) },
            ]}
          >
            {cameraCanRender ? (
              <CameraView
                style={StyleSheet.absoluteFill}
                facing={facing}
                enableTorch={flashOn && facing === "back"}
                barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
                onBarcodeScanned={scanEnabled ? handleBarcodeScanned : undefined}
                onCameraReady={() => setCameraReady(true)}
                onMountError={() => {
                  setCameraError(true);
                  setCameraReady(false);
                }}
              />
            ) : (
              <CameraFallback
                available={cameraAvailable}
                permission={permission}
                cameraError={cameraError}
                t={t}
                onRequestPermission={() => void enableCamera()}
              />
            )}
            {cameraCanRender ? (
              <>
                <View pointerEvents="none" style={styles.scanTarget}>
                  <View style={styles.targetCornerTopLeft} />
                  <View style={styles.targetCornerTopRight} />
                  <View style={styles.targetCornerBottomLeft} />
                  <View style={styles.targetCornerBottomRight} />
                </View>
                <View style={[styles.cameraControls, { direction }]}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("toggleFlash")}
                    onPress={() => setFlashOn((current) => !current)}
                    disabled={facing !== "back"}
                    style={({ pressed }) => [
                      styles.cameraControl,
                      flashOn && styles.cameraControlActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Ionicons
                      name={flashOn ? "flash" : "flash-outline"}
                      size={20}
                      color={flashOn ? colors.primaryText : colors.text}
                    />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("switchCamera")}
                    onPress={() => {
                      setFlashOn(false);
                      setFacing((current) => (current === "back" ? "front" : "back"));
                    }}
                    style={({ pressed }) => [styles.cameraControl, pressed && styles.pressed]}
                  >
                    <Ionicons name="camera-reverse-outline" size={20} color={colors.text} />
                  </Pressable>
                </View>
                {!cameraReady ? (
                  <View style={styles.cameraLoading}>
                    <Text style={styles.cameraLoadingText}>{t("cameraLoading")}</Text>
                  </View>
                ) : null}
                {!scanEnabled ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={scanNext}
                    style={({ pressed }) => [styles.scanAgain, pressed && styles.pressed]}
                  >
                    <Ionicons name="scan-outline" size={17} color={colors.primaryText} />
                    <Text style={styles.scanAgainText}>{t("scanAgain")}</Text>
                  </Pressable>
                ) : null}
              </>
            ) : null}
          </View>
        </View>

        <View style={styles.manualSection}>
          <Text style={styles.sectionTitle}>{t("manualSearch")}</Text>
          <View style={[styles.searchBar, { direction }]}>
            <Ionicons name="search-outline" size={19} color={colors.textMuted} />
            <TextInput
              accessibilityLabel={t("scanSearchPlaceholder")}
              value={search}
              onChangeText={setSearch}
              placeholder={t("scanSearchPlaceholder")}
              placeholderTextColor={colors.textMuted}
              style={[
                styles.searchInput,
                { textAlign: direction === "rtl" ? "right" : "left" },
              ]}
            />
            {search ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("clearSearch")}
                onPress={() => setSearch("")}
              >
                <Ionicons name="close-circle" size={19} color={colors.textMuted} />
              </Pressable>
            ) : null}
          </View>
          {matches.length > 0 ? (
            <View style={styles.searchResults}>
              {matches.map((item) => (
                <Pressable
                  key={item.member.id}
                  accessibilityRole="button"
                  onPress={() => selectMember(item.member, "manual")}
                  style={({ pressed }) => [styles.searchResult, pressed && styles.pressed]}
                >
                  <View
                    style={[
                      styles.resultAvatar,
                      { borderColor: getMemberStatusColor(item.status) },
                    ]}
                  >
                    <Text style={[styles.resultInitial, { color: getMemberStatusColor(item.status) }]}>
                      {item.member.name.trim().slice(0, 1)}
                    </Text>
                  </View>
                  <View style={styles.resultInfo}>
                    <Text style={styles.resultName}>{item.member.name}</Text>
                    <Text style={styles.resultMeta}>
                      {item.member.memberNumber} · {item.member.phone}
                    </Text>
                  </View>
                  <Text style={styles.selectText}>{t("selectMember")}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>

        {selectedItem ? (
          <View style={styles.selectedCard}>
            <View style={[styles.selectedHeader, { direction }]}>
              <View
                style={[
                  styles.selectedAvatar,
                  { borderColor: getMemberStatusColor(selectedItem.status) },
                ]}
              >
                <Text
                  style={[
                    styles.selectedInitial,
                    { color: getMemberStatusColor(selectedItem.status) },
                  ]}
                >
                  {selectedItem.member.name.trim().slice(0, 1)}
                </Text>
              </View>
              <View style={styles.selectedInfo}>
                <Text style={styles.selectedName}>{selectedItem.member.name}</Text>
                <Text style={styles.selectedMeta}>
                  {selectedItem.member.memberNumber} · {selectedItem.member.phone}
                </Text>
                <Text style={styles.selectedMeta}>
                  {getMemberDetail(selectedItem, t)}
                </Text>
              </View>
              <View
                style={[
                  styles.statusBadge,
                  { backgroundColor: `${getMemberStatusColor(selectedItem.status)}20` },
                ]}
              >
                <Text
                  style={[
                    styles.statusText,
                    { color: getMemberStatusColor(selectedItem.status) },
                  ]}
                >
                  {getMemberStatusLabel(selectedItem.status, t)}
                </Text>
              </View>
            </View>

            {selectedItem.hasOutstandingBalance ? (
              <Text style={styles.balanceText}>
                {t("amountDue", {
                  amount: `${formatNumber(selectedItem.remainingAmount)} ${data.gym.currency}`,
                })}
              </Text>
            ) : null}

            {feedback?.kind === "success" ? (
              <View style={styles.successNotice}>
                <View style={styles.noticeIconWrap}>
                  <Ionicons name="checkmark-circle" size={22} color="#10B981" />
                </View>
                <View style={styles.noticeCopy}>
                  <Text style={styles.successTitle}>{t("attendanceTitle")}</Text>
                  <Text style={styles.successText}>
                    {t("attendanceSuccess", { time: formatTime(feedback.at) })}
                  </Text>
                </View>
              </View>
            ) : null}
            {feedback?.kind === "error" ? (
              <View style={styles.errorNotice}>
                <View style={styles.noticeIconWrapError}>
                  <Ionicons name="alert-circle" size={22} color="#EF4444" />
                </View>
                <View style={styles.noticeCopy}>
                  <Text style={styles.errorTitle}>{t("attendanceTitle")}</Text>
                  <Text style={styles.errorText}>{feedback.message}</Text>
                </View>
              </View>
            ) : null}
            {!feedback && duplicateInfo ? (
              <View style={styles.warningNotice}>
                <View style={styles.noticeIconWrapWarning}>
                  <Ionicons name="time" size={22} color="#F5B719" />
                </View>
                <View style={styles.noticeCopy}>
                  <Text style={styles.warningTitle}>{t("attendanceTitle")}</Text>
                  <Text style={styles.warningText}>
                    {t("checkInDuplicate", {
                      lastTime: formatTime(duplicateInfo.lastCheckIn.checkedInAt),
                      nextTime: formatTime(duplicateInfo.nextAllowedAt),
                    })}
                  </Text>
                </View>
              </View>
            ) : null}
            {!feedback && registrationPreview?.status === "error" ? (
              <View style={styles.errorNotice}>
                <View style={styles.noticeIconWrapError}>
                  <Ionicons name="alert-circle" size={22} color="#EF4444" />
                </View>
                <View style={styles.noticeCopy}>
                  <Text style={styles.errorTitle}>{t("attendanceTitle")}</Text>
                  <Text style={styles.errorText}>{registrationPreview.message}</Text>
                </View>
              </View>
            ) : null}
            {membershipBlocked ? (
              <View style={styles.errorNotice}>
                <View style={styles.noticeIconWrapError}>
                  <Ionicons name="shield-outline" size={22} color="#EF4444" />
                </View>
                <View style={styles.noticeCopy}>
                  <Text style={styles.errorTitle}>{t("attendanceTitle")}</Text>
                  <Text style={styles.errorText}>{t("checkInMembershipBlocked")}</Text>
                </View>
              </View>
            ) : null}

            <View style={[styles.selectedActions, { direction }]}>
              <Pressable
                accessibilityRole="button"
                onPress={registerSelectedMember}
                disabled={Boolean(duplicateInfo) || Boolean(membershipBlocked)}
                style={({ pressed }) => [
                  styles.checkInButton,
                  (duplicateInfo || membershipBlocked) && styles.disabledButton,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons name="checkmark-done-outline" size={19} color={colors.primaryText} />
                <Text style={styles.checkInText}>{t("registerCheckIn")}</Text>
              </Pressable>
              <QuickAction
                icon="refresh-outline"
                label={t("renewSubscription")}
                color={colors.expiring}
                onPress={() => openMemberProfile(selectedItem)}
              />
              {selectedItem.hasOutstandingBalance ? (
                <QuickAction
                  icon="cash-outline"
                  label={t("collectBalance")}
                  color={colors.balance}
                  onPress={() => openMemberProfile(selectedItem)}
                />
              ) : null}
              {selectedItem.status === "frozen" ? (
                <QuickAction
                  icon="play-outline"
                  label={t("resumeForCheckIn")}
                  color={colors.primary}
                  onPress={() => resumeSubscription(selectedItem)}
                />
              ) : null}

            </View>
          </View>
        ) : null}

        <View style={styles.todaySection}>
          <View style={[styles.todayHeader, { direction }]}>
            <Text style={styles.sectionTitle}>{t("todayCheckIns")}</Text>
            <View style={styles.todayCount}>
              <Text style={styles.todayCountText}>{formatNumber(todayRecords.length)}</Text>
            </View>
          </View>
          {todayRecords.length > 0 ? (
            todayRecords.slice(0, 5).map((record) => (
              <TodayAttendanceRow
                key={record.id}
                record={record}
                member={memberById.get(record.memberId)}
                item={statusByMemberId.get(record.memberId)}
                time={formatTime(record.checkedInAt)}
                t={t}
              />
            ))
          ) : (
            <View style={styles.emptyToday}>
              <Ionicons name="time-outline" size={23} color={colors.textMuted} />
              <Text style={styles.emptyTodayText}>{t("noTodayCheckIns")}</Text>
            </View>
          )}
        </View>
        </ScrollView>
      </SafeAreaView>
    </>
  );
}

interface CameraFallbackProps {
  available: boolean | null;
  permission: { granted: boolean } | null;
  cameraError: boolean;
  t: ReturnType<typeof useLocale>["t"];
  onRequestPermission: () => void;
}

function CameraFallback({
  available,
  permission,
  cameraError,
  t,
  onRequestPermission,
}: CameraFallbackProps) {
  const message =
    cameraError
      ? t("cameraStartError")
      : available === false
        ? t("cameraUnavailable")
        : permission && !permission.granted
          ? t("cameraPermissionMessage")
          : t("cameraLoading");
  const needsPermission = available !== false && !cameraError && permission?.granted === false;

  return (
    <View style={styles.cameraFallback}>
      <View style={styles.cameraIcon}>
        <Ionicons name="camera-outline" size={32} color={colors.primary} />
      </View>
      <Text style={styles.cameraFallbackTitle}>
        {needsPermission ? t("cameraPermissionTitle") : t("cameraUnavailable")}
      </Text>
      <Text style={styles.cameraFallbackMessage}>{message}</Text>
      {needsPermission ? (
        <Pressable
          accessibilityRole="button"
          onPress={onRequestPermission}
          style={({ pressed }) => [styles.permissionButton, pressed && styles.pressed]}
        >
          <Ionicons name="camera-outline" size={17} color={colors.primaryText} />
          <Text style={styles.permissionButtonText}>{t("requestCameraPermission")}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

interface QuickActionProps {
  icon: "refresh-outline" | "cash-outline" | "play-outline" | "logo-whatsapp";
  label: string;
  color: string;
  onPress: () => void;
}

function QuickAction({ icon, label, color, onPress }: QuickActionProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.quickAction, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={18} color={color} />
      <Text style={[styles.quickActionText, { color }]}>
        {label}
      </Text>
    </Pressable>
  );
}

interface TodayAttendanceRowProps {
  record: AttendanceRecord;
  member: Member | undefined;
  item: MemberListItem | undefined;
  time: string;
  t: ReturnType<typeof useLocale>["t"];
}

function TodayAttendanceRow({ record, member, item, time, t }: TodayAttendanceRowProps) {
  const color = getMemberStatusColor(item?.status ?? null);
  const initials = member?.name.trim().slice(0, 1) ?? "?";

  return (
    <View style={styles.todayRow}>
      <View style={[styles.todayAvatar, { borderColor: color }]}>
        <Text style={[styles.todayInitial, { color }]}>{initials}</Text>
      </View>
      <View style={styles.todayInfo}>
        <Text style={styles.todayName}>
          {member?.name ?? t("unknownMember")}
        </Text>
        <Text style={[styles.todayStatus, { color }]}>
          {getMemberStatusLabel(item?.status ?? null, t)}
        </Text>
      </View>
      <View style={styles.timeStamp}>
        <View style={[styles.statusDot, { backgroundColor: color }]} />
        <Text style={styles.timeText}>{time}</Text>
        <Text style={styles.sourceText}>
          {t(record.source === "qr" ? "attendanceSourceQr" : "attendanceSourceManual")}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#050B1A",
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xl * 2,
    gap: spacing.lg,
  },
  header: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.sm,
  },
  backButton: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    color: colors.text,
    fontSize: 20,
    fontFamily: fontFamilies.heading,
  },
  subtitle: {
    color: colors.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
  localBadge: {
    minHeight: 28,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: "#10372D",
  },
  localDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.active,
  },
  localText: {
    color: colors.active,
    fontSize: 10,
    fontWeight: "800",
  },
  cameraCard: {
    width: "100%",
    maxWidth: 720,
    alignSelf: "center",
    padding: spacing.sm,
    borderRadius: radii.card,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cameraFrame: {
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.control,
    backgroundColor: colors.surfaceRaised,
  },
  cameraFallback: {
    flex: 1,
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.md,
    gap: spacing.sm,
  },
  cameraIcon: {
    width: 58,
    height: 58,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 29,
    backgroundColor: colors.surface,
  },
  cameraFallbackTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "800",
    textAlign: "center",
  },
  cameraFallbackMessage: {
    maxWidth: 280,
    color: colors.textMuted,
    fontSize: 12,
    textAlign: "center",
  },
  permissionButton: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    marginTop: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radii.control,
    backgroundColor: colors.primary,
  },
  permissionButtonText: {
    color: colors.primaryText,
    fontSize: 12,
    fontWeight: "800",
  },
  scanTarget: {
    position: "absolute",
    width: 190,
    height: 190,
    borderWidth: 1,
    borderColor: `${colors.primary}80`,
    borderRadius: 22,
  },
  targetCornerTopLeft: {
    position: "absolute",
    top: -2,
    left: -2,
    width: 34,
    height: 34,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderColor: colors.primary,
    borderTopLeftRadius: 14,
  },
  targetCornerTopRight: {
    position: "absolute",
    top: -2,
    right: -2,
    width: 34,
    height: 34,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderColor: colors.primary,
    borderTopRightRadius: 14,
  },
  targetCornerBottomLeft: {
    position: "absolute",
    bottom: -2,
    left: -2,
    width: 34,
    height: 34,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderColor: colors.primary,
    borderBottomLeftRadius: 14,
  },
  targetCornerBottomRight: {
    position: "absolute",
    bottom: -2,
    right: -2,
    width: 34,
    height: 34,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderColor: colors.primary,
    borderBottomRightRadius: 14,
  },
  cameraControls: {
    position: "absolute",
    top: spacing.sm,
    left: spacing.sm,
    right: spacing.sm,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  cameraControl: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 20,
    backgroundColor: "rgba(5,11,26,0.72)",
  },
  cameraControlActive: {
    backgroundColor: colors.primary,
  },
  cameraLoading: {
    position: "absolute",
    bottom: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
    backgroundColor: "rgba(5,11,26,0.72)",
  },
  cameraLoadingText: {
    color: colors.text,
    fontSize: 11,
  },
  scanAgain: {
    position: "absolute",
    bottom: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    minHeight: 40,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
  },
  scanAgainText: {
    color: colors.primaryText,
    fontSize: 12,
    fontWeight: "800",
  },
  manualSection: {
    gap: spacing.sm,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "800",
  },
  searchBar: {
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    color: colors.text,
    fontSize: 13,
  },
  searchResults: {
    overflow: "hidden",
    borderRadius: radii.control,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchResult: {
    minHeight: 58,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  resultAvatar: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderRadius: 19,
    backgroundColor: colors.surfaceRaised,
  },
  resultInitial: {
    fontSize: 15,
    fontWeight: "800",
  },
  resultInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  resultName: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  resultMeta: {
    color: colors.textMuted,
    fontSize: 10,
    writingDirection: "ltr",
  },
  selectText: {
    flexShrink: 1,
    color: colors.primary,
    fontSize: 11,
    fontWeight: "800",
  },
  selectedCard: {
    padding: spacing.md,
    gap: spacing.sm,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  selectedHeader: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.sm,
  },
  selectedAvatar: {
    width: 52,
    height: 52,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 26,
    borderWidth: 2,
    backgroundColor: colors.surfaceRaised,
  },
  selectedInitial: {
    fontSize: 21,
    fontWeight: "900",
  },
  selectedInfo: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  selectedName: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "800",
  },
  selectedMeta: {
    color: colors.textMuted,
    fontSize: 10,
  },
  statusBadge: {
    maxWidth: "100%",
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
  },
  statusText: {
    flexShrink: 1,
    fontSize: 10,
    fontWeight: "800",
  },
  balanceText: {
    color: colors.balance,
    fontSize: 12,
    fontWeight: "800",
  },
  successNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.control,
    backgroundColor: "#0D382A",
    borderWidth: 1,
    borderColor: "#10B98144",
  },
  successTitle: {
    color: colors.active,
    fontSize: 12,
    fontWeight: "900",
  },
  successText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
    marginTop: 2,
  },
  errorNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.control,
    backgroundColor: "#3A1D24",
    borderWidth: 1,
    borderColor: "#EF444444",
  },
  errorTitle: {
    color: colors.expired,
    fontSize: 12,
    fontWeight: "900",
  },
  errorText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
    marginTop: 2,
  },
  warningNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.control,
    backgroundColor: "#3A2E1A",
    borderWidth: 1,
    borderColor: "#F5B71944",
  },
  warningTitle: {
    color: colors.expiring,
    fontSize: 12,
    fontWeight: "900",
  },
  warningText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
    marginTop: 2,
  },
  noticeIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#10B98122",
  },
  noticeIconWrapError: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#EF444422",
  },
  noticeIconWrapWarning: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F5B71922",
  },
  noticeCopy: {
    flex: 1,
    minWidth: 0,
  },
  selectedActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  checkInButton: {
    minHeight: 42,
    flexGrow: 1,
    flexBasis: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    borderRadius: radii.control,
    backgroundColor: colors.primary,
  },
  checkInText: {
    color: colors.primaryText,
    fontSize: 13,
    fontWeight: "800",
  },
  disabledButton: {
    opacity: 0.45,
  },
  quickAction: {
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceRaised,
  },
  quickActionText: {
    flexShrink: 1,
    fontSize: 10,
    fontWeight: "700",
  },
  todaySection: {
    gap: spacing.sm,
  },
  todayHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  todayCount: {
    minWidth: 30,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceRaised,
  },
  todayCountText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: "800",
  },
  todayRow: {
    minHeight: 62,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  todayAvatar: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderRadius: 19,
    backgroundColor: colors.surfaceRaised,
  },
  todayInitial: {
    fontSize: 14,
    fontWeight: "800",
  },
  todayInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  todayName: {
    color: colors.text,
    fontSize: 12,
    fontWeight: "700",
  },
  todayStatus: {
    fontSize: 10,
    fontWeight: "700",
  },
  timeStamp: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  timeText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: "800",
    writingDirection: "ltr",
  },
  sourceText: {
    color: colors.textMuted,
    fontSize: 9,
  },
  emptyToday: {
    minHeight: 70,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    borderRadius: radii.control,
    backgroundColor: colors.surface,
  },
  emptyTodayText: {
    color: colors.textMuted,
    fontSize: 12,
  },
  pressed: {
    opacity: 0.72,
  },
});
