import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/FontText";
import { formatNumber } from "@/localization/formatNumbers";
import { colors, radii, spacing } from "@/theme/tokens";
import {
  getMemberDetail,
  getMemberStatusColor,
  getMemberStatusLabel,
  getPlanLabel,
  type MemberListItem,
  type Translate,
} from "@/features/members/memberList";

type IconName = ComponentProps<typeof Ionicons>["name"];

interface MemberCardProps {
  item: MemberListItem;
  direction: "rtl" | "ltr";
  currency: string;
  t: Translate;
  onOpen: () => void;
  onRenew: () => void;
  onPayment: () => void;
  onResume: () => void;
}

export function MemberCard({
  item,
  direction,
  currency,
  t,
  onOpen,
  onRenew,
  onPayment,
  onResume,
}: MemberCardProps) {
  const statusColor = getMemberStatusColor(item.status);
  const statusIcon = getStatusIcon(item.status);
  const initials = item.member.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("");

  return (
    <View style={[styles.card, { direction }]}>
      <View style={styles.mainRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("openMemberProfile", { name: item.member.name })}
          onPress={onOpen}
          style={({ pressed }) => [styles.identity, pressed && styles.pressed]}
        >
          <View style={[styles.avatar, { borderColor: statusColor }]}>
            <Text style={[styles.avatarText, { color: statusColor }]}>{initials}</Text>
          </View>
          <View style={styles.memberInfo}>
            <Text style={[styles.memberName, { writingDirection: direction }]}>
              {item.member.name}
            </Text>
            <Text style={styles.plan}>
              {getPlanLabel(item.plan?.code, t)} · {item.member.memberNumber}
            </Text>
            <Text style={[styles.detail, { writingDirection: direction }]}>
              {getMemberDetail(item, t)}
            </Text>
          </View>
        </Pressable>
        <View style={styles.statusColumn}>
          <View style={[styles.statusBadge, { backgroundColor: `${statusColor}20` }]}>
            <Ionicons name={statusIcon} size={13} color={statusColor} />
            <Text style={[styles.statusText, { color: statusColor }]}>
              {getMemberStatusLabel(item.status, t)}
            </Text>
          </View>
          {item.hasOutstandingBalance ? (
            <Text style={styles.dueText}>
              {t("amountDue", {
                amount: `${formatNumber(item.remainingAmount)} ${currency}`,
              })}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={[styles.actions, { direction }]}>
        {item.status === "frozen" ? (
          <MemberAction
            icon="play-outline"
            label={t("resumeSubscription")}
            color={colors.primary}
            onPress={onResume}
          />
        ) : (
          <MemberAction
            icon="refresh-outline"
            label={t("renew")}
            color={colors.expiring}
            onPress={onRenew}
          />
        )}
        {item.hasOutstandingBalance ? (
          <MemberAction
            icon="cash-outline"
            label={t("payment")}
            color={colors.balance}
            onPress={onPayment}
          />
        ) : null}
      </View>
    </View>
  );
}

interface MemberActionProps {
  icon: IconName;
  label: string;
  color: string;
  onPress: () => void;
}

function MemberAction({ icon, label, color, onPress }: MemberActionProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={16} color={color} />
      <Text style={[styles.actionText, { color }]}>
        {label}
      </Text>
    </Pressable>
  );
}

function getStatusIcon(status: MemberListItem["status"]): IconName {
  switch (status) {
    case "active":
      return "checkmark-circle-outline";
    case "expiring":
      return "time-outline";
    case "expired":
      return "close-circle-outline";
    case "frozen":
      return "pause-circle-outline";
    default:
      return "help-circle-outline";
  }
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.control,
    padding: spacing.md,
    marginBottom: spacing.sm,
    gap: spacing.sm,
  },
  mainRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
  },
  identity: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceRaised,
  },
  avatarText: {
    fontSize: 15,
    fontWeight: "800",
  },
  memberInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  memberName: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "800",
  },
  plan: {
    color: colors.textMuted,
    fontSize: 12,
  },
  detail: {
    color: colors.textMuted,
    fontSize: 11,
  },
  statusColumn: {
    maxWidth: "38%",
    minWidth: 0,
    alignItems: "flex-end",
    gap: spacing.xs,
  },
  statusBadge: {
    flexDirection: "row",
    flexWrap: "wrap",
    maxWidth: "100%",
    alignItems: "center",
    gap: 4,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  statusText: {
    flexShrink: 1,
    fontSize: 10,
    fontWeight: "800",
  },
  dueText: {
    flexShrink: 1,
    color: colors.balance,
    fontSize: 10,
    fontWeight: "700",
    textAlign: "right",
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-start",
    flexWrap: "wrap",
    gap: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
  },
  action: {
    flexGrow: 1,
    flexBasis: "28%",
    minWidth: 82,
    minHeight: 34,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceRaised,
  },
  actionText: {
    flexShrink: 1,
    fontSize: 11,
    fontWeight: "700",
  },
  pressed: {
    opacity: 0.72,
  },
});
