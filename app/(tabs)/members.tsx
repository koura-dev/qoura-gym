import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Text, TextInput } from "@/components/FontText";
import { SafeAreaView } from "react-native-safe-area-context";
import { useGymData } from "@/data/GymDataProvider";
import { unfreezeSubscription } from "@/domain/calculations/freezing";
import type { Member, Payment, Subscription } from "@/domain/models";
import { addDaysToDate } from "@/domain/dateInput";
import { summarizeSubscription } from "@/domain/calculations/subscriptions";
import { newId } from "@/domain/ids";
import { AddMemberModal } from "@/features/members/AddMemberModal";
import { MemberCard } from "@/features/members/MemberCard";
import { RenewSubscriptionModal } from "@/features/members/RenewSubscriptionModal";
import {
  buildMemberListItems,
  countMembersByFilter,
  filterAndSortMembers,
} from "@/features/members/memberList";
import type { MemberFilter, MemberSort } from "@/features/members/types";
import { useLocale } from "@/localization/LocaleProvider";
import { formatNumber } from "@/localization/formatNumbers";
import { colors, fontFamilies, radii, spacing } from "@/theme/tokens";
import { useResponsiveLayout } from "@/theme/useResponsiveLayout";

const filters: MemberFilter[] = [
  "all",
  "active",
  "expiring",
  "expired",
  "frozen",
  "balanceDue",
];
const sorts: MemberSort[] = ["newest", "name", "expiration", "plan"];
const filterMessage: Record<MemberFilter, Parameters<ReturnType<typeof useLocale>["t"]>[0]> = {
  all: "filterAll",
  active: "filterActive",
  expiring: "filterExpiring",
  expired: "filterExpired",
  frozen: "filterFrozen",
  balanceDue: "filterBalanceDue",
};
const sortMessage: Record<MemberSort, Parameters<ReturnType<typeof useLocale>["t"]>[0]> = {
  newest: "sortNewest",
  name: "sortName",
  expiration: "sortExpiration",
  plan: "sortPlan",
};
const filterColors: Record<MemberFilter, string> = {
  all: colors.primary,
  active: colors.active,
  expiring: colors.expiring,
  expired: colors.expired,
  frozen: colors.textMuted,
  balanceDue: colors.balance,
};
const pageSize = 20;

function isMemberFilter(value: unknown): value is MemberFilter {
  return typeof value === "string" && filters.includes(value as MemberFilter);
}

export default function MembersScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ filter?: string | string[]; intent?: string | string[] }>();
  const { direction, locale, t } = useLocale();
  const { isTablet, contentStyle } = useResponsiveLayout();
  const { data, addMember, addPayment, addSubscription, updateSubscription } = useGymData();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<MemberFilter>(
    isMemberFilter(params.filter) ? params.filter : "all",
  );
  const [sort, setSort] = useState<MemberSort>("newest");
  const [visibleCount, setVisibleCount] = useState(pageSize);
  const [addVisible, setAddVisible] = useState(false);
  const [renewTarget, setRenewTarget] =
    useState<ReturnType<typeof buildMemberListItems>[number] | null>(null);

  const listItems = useMemo(() => buildMemberListItems(data, new Date()), [data]);
  const counts = useMemo(() => countMembersByFilter(listItems), [listItems]);
  const filteredItems = useMemo(
    () => filterAndSortMembers(listItems, search, filter, sort, locale, t),
    [filter, listItems, locale, search, sort, t],
  );
  const visibleItems = useMemo(
    () => filteredItems.slice(0, visibleCount),
    [filteredItems, visibleCount],
  );
  const activePlans = useMemo(
    () => data.membershipPlans.filter((plan) => plan.isActive),
    [data.membershipPlans],
  );

  useEffect(() => {
    setVisibleCount(pageSize);
  }, [filter, search, sort]);

  useEffect(() => {
    const routeFilter = Array.isArray(params.filter) ? params.filter[0] : params.filter;
    if (isMemberFilter(routeFilter)) {
      setFilter(routeFilter);
    }
  }, [params.filter]);

  useEffect(() => {
    const intent = Array.isArray(params.intent) ? params.intent[0] : params.intent;
    if (intent === "add") {
      setAddVisible(true);
      router.setParams({ intent: undefined });
    }
  }, [params.intent, router]);

  function createMember(
    name: string,
    phone: string,
    planId: string,
    startsAt: string,
    initialPayment: number,
  ) {
    const plan = activePlans.find((candidate) => candidate.id === planId);
    if (!plan) {
      return "selectMembershipPlan" as const;
    }
    const now = new Date();
    const startDate = new Date(startsAt);
    const endsAt = addDaysToDate(startDate, plan.durationDays);
    const timestamp = now.toISOString();
    const maxMemberNumber = data.members.reduce((max, member) => {
      const current = Number.parseInt(member.memberNumber, 10);
      return Number.isFinite(current) ? Math.max(max, current) : max;
    }, 0);
    const member: Member = {
      id: newId(),
      memberNumber: String(maxMemberNumber + 1).padStart(4, "0"),
      name,
      phone,
      joinedAt: timestamp,
      updatedAt: timestamp,
      deletedAt: null,
    };
    const subscription: Subscription = {
      id: newId(),
      memberId: member.id,
      planId: plan.id,
      startsAt: startDate.toISOString(),
      endsAt: endsAt.toISOString(),
      price: plan.price,
      status: "active",
      updatedAt: timestamp,
      deletedAt: null,
    };
    subscription.status = summarizeSubscription(
      subscription,
      now,
      data.settings.reminderDaysBeforeExpiry,
    ).status;
    addMember(member, subscription);
    const initialPaymentRecord: Payment | null =
      initialPayment > 0
        ? {
            id: newId(),
            memberId: member.id,
            subscriptionId: subscription.id,
            amount: initialPayment,
            method: "cash",
            paidAt: timestamp,
            updatedAt: timestamp,
            deletedAt: null,
          }
        : null;
    if (initialPaymentRecord) {
      addPayment(initialPaymentRecord);
    }
    setSearch("");
    setFilter("all");
    setSort("newest");
    return null;
  }

  function renewMember(item: (typeof listItems)[number]) {
    if (activePlans.length === 0) {
      Alert.alert(t("renewSubscription"), t("selectMembershipPlan"));
      return;
    }
    setRenewTarget(item);
  }

  function completeRenewal(
    memberId: string,
    planId: string,
    startsAt: string,
    initialPayment: number,
  ) {
    const plan = activePlans.find((candidate) => candidate.id === planId);
    if (!plan) {
      Alert.alert(t("renewSubscription"), t("selectMembershipPlan"));
      return;
    }
    const now = new Date();
    const timestamp = now.toISOString();
    const endDate = addDaysToDate(new Date(startsAt), plan.durationDays);
    const subscription: Subscription = {
      id: newId(),
      memberId,
      planId: plan.id,
      startsAt,
      endsAt: endDate.toISOString(),
      price: plan.price,
      status: "active",
      updatedAt: timestamp,
      deletedAt: null,
    };
    subscription.status = summarizeSubscription(
      subscription,
      now,
      data.settings.reminderDaysBeforeExpiry,
    ).status;
    addSubscription(subscription);
    if (initialPayment > 0) {
      addPayment({
        id: newId(),
        memberId,
        subscriptionId: subscription.id,
        amount: initialPayment,
        method: "cash",
        paidAt: timestamp,
        updatedAt: timestamp,
        deletedAt: null,
      });
    }
    Alert.alert(t("renewSubscription"), t("renewalStarted"));
  }

  function resumeMember(item: (typeof listItems)[number]) {
    if (!item.subscription || item.status !== "frozen") {
      Alert.alert(t("resumeSubscription"), t("statusNoSubscription"));
      return;
    }
    updateSubscription(
      unfreezeSubscription(
        item.subscription,
        new Date(),
        data.settings.reminderDaysBeforeExpiry,
      ),
    );
  }

  function openMember(memberId: string) {
    router.push({ pathname: "/members/[memberId]", params: { memberId } });
  }

  function loadMore() {
    if (visibleCount < filteredItems.length) {
      setVisibleCount((current) => Math.min(current + pageSize, filteredItems.length));
    }
  }

  const directionStyle = { direction };

  return (
    <SafeAreaView edges={["top"]} style={styles.safeArea}>
      <View style={styles.screen}>
        <FlatList
          key={isTablet ? "member-grid" : "member-list"}
          data={visibleItems}
          numColumns={isTablet ? 2 : 1}
          columnWrapperStyle={isTablet ? styles.memberGridRow : undefined}
          keyExtractor={(item) => item.member.id}
          renderItem={({ item }) => (
            <View style={isTablet ? styles.memberGridItem : styles.memberListItem}>
              <MemberCard
                item={item}
                direction={direction}
                currency={data.gym.currency}
                t={t}
                onOpen={() => openMember(item.member.id)}
                onRenew={() => renewMember(item)}
                onPayment={() => router.push("/(tabs)/finance")}
                onResume={() => resumeMember(item)}
              />
            </View>
          )}
          ListHeaderComponent={
            <View style={styles.header}>
              <View style={[styles.titleRow, directionStyle]}>
                <View style={styles.titleCopy}>
                  <Text style={[styles.title, { writingDirection: direction }]}>
                    {t("membersTitle")}
                  </Text>
                  <Text style={styles.memberCount}>
                    {t("memberCount", { count: formatNumber(counts.all) })}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("createMemberTitle")}
                  onPress={() => setAddVisible(true)}
                  style={({ pressed }) => [styles.headerAdd, pressed && styles.pressed]}
                >
                  <Ionicons name="person-add-outline" size={20} color={colors.primaryText} />
                </Pressable>
              </View>

              <View style={[styles.searchBar, directionStyle]}>
                <Ionicons name="search-outline" size={19} color={colors.textMuted} />
                <TextInput
                  accessibilityLabel={t("searchMembers")}
                  value={search}
                  onChangeText={setSearch}
                  placeholder={t("searchMembers")}
                  placeholderTextColor={colors.textMuted}
                  returnKeyType="search"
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
                    hitSlop={8}
                  >
                    <Ionicons name="close-circle" size={19} color={colors.textMuted} />
                  </Pressable>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("searchQr")}
                  onPress={() => router.push("/attendance/scan")}
                  style={({ pressed }) => [styles.qrButton, pressed && styles.pressed]}
                >
                  <Ionicons name="qr-code-outline" size={20} color={colors.primary} />
                </Pressable>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={[styles.filterList, directionStyle]}
              >
                {filters.map((candidate) => (
                  <FilterChip
                    key={candidate}
                    label={t(filterMessage[candidate])}
                    count={counts[candidate]}
                    color={filterColors[candidate]}
                    selected={filter === candidate}
                    onPress={() => setFilter(candidate)}
                  />
                ))}
              </ScrollView>

              <View style={[styles.sortHeading, directionStyle]}>
                <Text style={styles.sortLabel}>{t("sortLabel")}</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.sortList}
                >
                  {sorts.map((candidate) => {
                    const selected = sort === candidate;
                    return (
                      <Pressable
                        key={candidate}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => setSort(candidate)}
                        style={[
                          styles.sortChip,
                          selected && styles.sortChipSelected,
                        ]}
                      >
                        <Text
                          style={[
                            styles.sortText,
                            selected && styles.sortTextSelected,
                          ]}
                        >
                          {t(sortMessage[candidate])}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            </View>
          }
          ListEmptyComponent={
            <EmptyMembers
              query={search.trim()}
              hasMembers={counts.all > 0}
              direction={direction}
              t={t}
              onAdd={() => setAddVisible(true)}
            />
          }
          ListFooterComponent={<View style={styles.listFooter} />}
          contentContainerStyle={[styles.listContent, contentStyle]}
          style={styles.list}
          showsVerticalScrollIndicator={false}
          initialNumToRender={12}
          maxToRenderPerBatch={12}
          windowSize={7}
          updateCellsBatchingPeriod={50}
          onEndReached={loadMore}
          onEndReachedThreshold={0.45}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("createMemberTitle")}
          onPress={() => setAddVisible(true)}
          style={({ pressed }) => [styles.floatingAdd, pressed && styles.pressed]}
        >
          <Ionicons name="add" size={30} color={colors.primaryText} />
        </Pressable>
      </View>

      <AddMemberModal
        visible={addVisible}
        requestedName={search.trim()}
        plans={activePlans}
        members={data.members}
        currency={data.gym.currency}
        direction={direction}
        t={t}
        onClose={() => setAddVisible(false)}
        onCreate={createMember}
      />
      <RenewSubscriptionModal
        visible={renewTarget !== null}
        plans={activePlans}
        defaultPlanId={renewTarget?.plan?.id}
        defaultStartsAt={
          renewTarget?.subscription &&
          Date.parse(renewTarget.subscription.endsAt) > Date.now()
            ? renewTarget.subscription.endsAt
            : new Date().toISOString()
        }
        currency={data.gym.currency}
        direction={direction}
        t={t}
        onClose={() => setRenewTarget(null)}
        onRenew={(planId, startsAt, initialPayment) => {
          if (renewTarget) {
            completeRenewal(
              renewTarget.member.id,
              planId,
              startsAt,
              initialPayment,
            );
            setRenewTarget(null);
          }
        }}
      />
    </SafeAreaView>
  );
}

interface FilterChipProps {
  label: string;
  count: number;
  color: string;
  selected: boolean;
  onPress: () => void;
}

function FilterChip({ label, count, color, selected, onPress }: FilterChipProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.filterChip,
        selected && { borderColor: color, backgroundColor: `${color}18` },
      ]}
    >
      <Text style={[styles.filterText, selected && { color }]}>{label}</Text>
      <Text style={[styles.filterCount, selected && { color }]}>
        {formatNumber(count)}
      </Text>
    </Pressable>
  );
}

interface EmptyMembersProps {
  query: string;
  hasMembers: boolean;
  direction: "rtl" | "ltr";
  t: ReturnType<typeof useLocale>["t"];
  onAdd: () => void;
}

function EmptyMembers({ query, hasMembers, direction, t, onAdd }: EmptyMembersProps) {
  const isSearchEmpty = Boolean(query) && hasMembers;
  const title = isSearchEmpty
    ? t("emptySearchTitle", { query })
    : t("emptyMembersTitle");
  const caption = isSearchEmpty ? t("emptySearchCaption") : t("emptyMembersCaption");
  const icon = isSearchEmpty ? "search-outline" : "people-outline";

  return (
    <View style={styles.emptyState}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} size={29} color={colors.primary} />
      </View>
      <Text style={[styles.emptyTitle, { writingDirection: direction }]}>{title}</Text>
      <Text style={[styles.emptyCaption, { writingDirection: direction }]}>{caption}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={onAdd}
        style={({ pressed }) => [styles.emptyButton, pressed && styles.pressed]}
      >
        <Ionicons name="person-add-outline" size={17} color={colors.primaryText} />
        <Text style={styles.emptyButtonText}>
          {isSearchEmpty
            ? t("addAsNewMember", { name: query })
            : t("createMemberTitle")}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  screen: {
    flex: 1,
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: spacing.md,
    paddingBottom: 8,
    flexGrow: 1,
  },
  memberGridRow: {
    gap: spacing.sm,
  },
  memberGridItem: {
    flex: 1,
    minWidth: 0,
  },
  memberListItem: {
    width: "100%",
  },
  header: {
    gap: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  titleCopy: {
    gap: 2,
  },
  title: {
    color: colors.text,
    fontSize: 24,
    fontFamily: fontFamilies.heading,
  },
  memberCount: {
    color: colors.textMuted,
    fontSize: 12,
  },
  headerAdd: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.control,
    backgroundColor: colors.primary,
  },
  searchBar: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.control,
    backgroundColor: colors.surface,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    color: colors.text,
    fontSize: 14,
    paddingVertical: spacing.xs,
  },
  qrButton: {
    width: 34,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
  },
  filterList: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  filterChip: {
    minHeight: 38,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
  },
  filterText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: "700",
  },
  filterCount: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "800",
  },
  sortHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  sortLabel: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: "700",
  },
  sortList: {
    flexDirection: "row",
    gap: spacing.xs,
  },
  sortChip: {
    minHeight: 32,
    justifyContent: "center",
    paddingHorizontal: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
  },
  sortChipSelected: {
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  sortText: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "700",
  },
  sortTextSelected: {
    color: colors.primary,
  },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl * 1.5,
    paddingBottom: spacing.xl * 2,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 32,
    backgroundColor: colors.surfaceRaised,
    marginBottom: spacing.md,
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 17,
    fontWeight: "800",
    textAlign: "center",
  },
  emptyCaption: {
    color: colors.textMuted,
    fontSize: 13,
    textAlign: "center",
    marginTop: spacing.xs,
  },
  emptyButton: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    marginTop: spacing.lg,
    paddingHorizontal: spacing.md,
    borderRadius: radii.control,
    backgroundColor: colors.primary,
  },
  emptyButtonText: {
    color: colors.primaryText,
    fontSize: 13,
    fontWeight: "800",
  },
  floatingAdd: {
    position: "absolute",
    right: spacing.md,
    bottom: spacing.md,
    width: 58,
    height: 58,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 29,
    backgroundColor: colors.primary,
    elevation: 7,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
  },
  listFooter: {
    height: 88,
  },
  pressed: {
    opacity: 0.72,
  },
});
