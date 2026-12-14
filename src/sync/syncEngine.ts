import { supabase, isSyncConfigured } from "@/sync/supabase";
import type { Gym, QouraData } from "@/domain/models";
import { checkUserHasGym, getGymId } from "@/sync/auth";
import AsyncStorage from "@react-native-async-storage/async-storage";

const LAST_SYNC_KEY_PREFIX = "qoura.lastSync.";
const LAST_SEQ_KEY_PREFIX = "qoura.lastSyncSeq.";
const LOCAL_SEED_GYM_ID = "gym-qoura";
const PAGE_SIZE = 500;
const UPSERT_BATCH_SIZE = 200;

type RecordKind =
  | "gym"
  | "membershipPlans"
  | "members"
  | "subscriptions"
  | "freezePeriods"
  | "payments"
  | "expenses"
  | "attendance";

type CollectionKind = Exclude<RecordKind, "gym">;

const COLLECTION_KINDS: CollectionKind[] = [
  "membershipPlans",
  "members",
  "subscriptions",
  "freezePeriods",
  "payments",
  "expenses",
  "attendance",
];

type SyncEntity = {
  id: string;
  updatedAt: string;
  deletedAt?: string | null;
};

interface RemoteRecordRow<T = SyncEntity> {
  owner_id: string;
  kind: RecordKind;
  id: string;
  data: T;
  updated_at: string;
  server_seq: number;
}

interface UpsertRecordRow {
  owner_id: string;
  kind: RecordKind;
  id: string;
  data: SyncEntity;
  updated_at: string;
}

function getLastSyncKey(userId: string): string {
  return `${LAST_SYNC_KEY_PREFIX}${userId}`;
}

function getLastSeqKey(userId: string): string {
  return `${LAST_SEQ_KEY_PREFIX}${userId}`;
}

async function readLastSync(userId: string): Promise<string | null> {
  try {
    return (await AsyncStorage.getItem(getLastSyncKey(userId))) ?? null;
  } catch {
    return null;
  }
}

async function writeLastSync(userId: string, timestamp: string): Promise<void> {
  try {
    await AsyncStorage.setItem(getLastSyncKey(userId), timestamp);
  } catch {
    // Ignore checkpoint write errors
  }
}

async function readLastSeq(userId: string): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(getLastSeqKey(userId));
    const parsed = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

async function writeLastSeq(userId: string, seq: number): Promise<void> {
  try {
    await AsyncStorage.setItem(getLastSeqKey(userId), String(seq));
  } catch {
    // Ignore checkpoint write errors
  }
}

function isNewer(a: string, b: string): boolean {
  return Date.parse(a) > Date.parse(b);
}

function mergeCollection<T extends SyncEntity>(localRows: T[], remoteRows: T[]): T[] {
  if (remoteRows.length === 0) return localRows;

  const merged = new Map<string, T>();
  for (const local of localRows) {
    merged.set(local.id, local);
  }

  for (const remote of remoteRows) {
    const existing = merged.get(remote.id);
    if (!existing || isNewer(remote.updatedAt, existing.updatedAt)) {
      merged.set(remote.id, remote);
    }
  }

  return Array.from(merged.values());
}

async function pullRecordsSince(
  userId: string,
  lastSeq: number,
): Promise<{ rows: RemoteRecordRow[]; maxSeq: number }> {
  const rows: RemoteRecordRow[] = [];
  let maxSeq = lastSeq;
  let from = 0;

  while (true) {
    const { data, error } = await supabase!
      .from("records")
      .select("owner_id, kind, id, data, updated_at, server_seq")
      .eq("owner_id", userId)
      .gt("server_seq", lastSeq)
      .order("server_seq", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw error;
    const batch = (data ?? []) as RemoteRecordRow[];
    for (const row of batch) {
      rows.push(row);
      if (row.server_seq > maxSeq) {
        maxSeq = row.server_seq;
      }
    }

    if (batch.length < PAGE_SIZE) {
      break;
    }
    from += PAGE_SIZE;
  }

  return { rows, maxSeq };
}

async function pushRecordBatches(rows: UpsertRecordRow[]): Promise<number> {
  let maxSeq = 0;
  for (let i = 0; i < rows.length; i += UPSERT_BATCH_SIZE) {
    const batch = rows.slice(i, i + UPSERT_BATCH_SIZE);
    const { data, error } = await supabase!
      .from("records")
      .upsert(batch, { onConflict: "owner_id,kind,id" })
      .select("server_seq");
    if (error) throw error;

    for (const item of (data ?? []) as Array<{ server_seq: number }>) {
      if (item.server_seq > maxSeq) {
        maxSeq = item.server_seq;
      }
    }
  }
  return maxSeq;
}

export async function runSync(
  getData: () => QouraData,
  setData: (data: QouraData) => void,
): Promise<void> {
  if (!isSyncConfigured || !supabase) return;

  const {
    data: { session },
  } = await supabase.auth.getSession();
  const userId = session?.user?.id;
  if (!userId) return;

  // Get the real gym UUID from AsyncStorage or staff table; never push the local seed ID
  const realGymId = (await getGymId()) ?? (await checkUserHasGym(userId));
  if (!realGymId || realGymId === LOCAL_SEED_GYM_ID) {
    return;
  }

  const { data: remoteGymMeta, error: gymMetaError } = await supabase
    .from("gyms")
    .select("id, name, status")
    .eq("id", realGymId)
    .single();

  if (gymMetaError || !remoteGymMeta || remoteGymMeta.status !== "active") {
    return;
  }

  const lastPushAt = await readLastSync(userId);
  const lastPulledSeq = await readLastSeq(userId);

  try {
    // 1. Pull remote records first so uninitialized local seed data never overwrites an existing gym
    const { rows: pulledRows, maxSeq: pulledMaxSeq } = await pullRecordsSince(
      userId,
      lastPulledSeq,
    );

    const pulledCollections: Record<CollectionKind, SyncEntity[]> = {
      membershipPlans: [],
      members: [],
      subscriptions: [],
      freezePeriods: [],
      payments: [],
      expenses: [],
      attendance: [],
    };
    let pulledGym: Gym | null = null;

    for (const row of pulledRows) {
      if (row.kind === "gym") {
        const gymData = row.data as unknown as Gym;
        if (!pulledGym || isNewer(gymData.updatedAt, pulledGym.updatedAt)) {
          pulledGym = { ...gymData, id: realGymId };
        }
      } else if (row.kind in pulledCollections) {
        pulledCollections[row.kind].push(row.data);
      }
    }

    // 2. Collect local changes newer than lastPushAt to push
    const syncStartedAt = new Date().toISOString();
    const currentData = getData();
    const toPush: UpsertRecordRow[] = [];

    const normalizedLocalGym: Gym = {
      ...currentData.gym,
      id: realGymId,
      name:
        currentData.gym.id === LOCAL_SEED_GYM_ID && currentData.gym.name === "Qoura"
          ? remoteGymMeta.name
          : currentData.gym.name,
    };

    const isSeedGym = currentData.gym.id === LOCAL_SEED_GYM_ID;
    const shouldPushGym = isSeedGym
      ? pulledGym === null
      : !lastPushAt || isNewer(normalizedLocalGym.updatedAt, lastPushAt);

    if (shouldPushGym) {
      toPush.push({
        owner_id: userId,
        kind: "gym",
        id: realGymId,
        data: normalizedLocalGym,
        updated_at: normalizedLocalGym.updatedAt,
      });
    }

    for (const kind of COLLECTION_KINDS) {
      const items = currentData[kind] as unknown as SyncEntity[];
      for (const item of items) {
        if (!lastPushAt || isNewer(item.updatedAt, lastPushAt)) {
          toPush.push({
            owner_id: userId,
            kind,
            id: item.id,
            data: item,
            updated_at: item.updatedAt,
          });
        }
      }
    }

    let maxSeq = pulledMaxSeq;
    if (toPush.length > 0) {
      const pushedMaxSeq = await pushRecordBatches(toPush);
      if (pushedMaxSeq > maxSeq) {
        maxSeq = pushedMaxSeq;
      }
    }

    // 3. Merge pulled changes into the latest local state
    const latest = getData();
    const latestNormalizedGym: Gym = {
      ...latest.gym,
      id: realGymId,
      name:
        latest.gym.id === LOCAL_SEED_GYM_ID && latest.gym.name === "Qoura"
          ? remoteGymMeta.name
          : latest.gym.name,
    };

    let mergedGym = latestNormalizedGym;
    if (pulledGym) {
      if (
        latest.gym.id === LOCAL_SEED_GYM_ID ||
        isNewer(pulledGym.updatedAt, latestNormalizedGym.updatedAt)
      ) {
        mergedGym = { ...pulledGym, id: realGymId };
      }
    }

    const hasPulledChanges = pulledRows.length > 0;
    const gymNeedsNormalization =
      latest.gym.id !== mergedGym.id || latest.gym.name !== mergedGym.name;

    if (hasPulledChanges || gymNeedsNormalization) {
      setData({
        ...latest,
        gym: mergedGym,
        membershipPlans: mergeCollection(
          latest.membershipPlans,
          pulledCollections.membershipPlans as unknown as QouraData["membershipPlans"],
        ),
        members: mergeCollection(
          latest.members,
          pulledCollections.members as unknown as QouraData["members"],
        ),
        subscriptions: mergeCollection(
          latest.subscriptions,
          pulledCollections.subscriptions as unknown as QouraData["subscriptions"],
        ),
        freezePeriods: mergeCollection(
          latest.freezePeriods,
          pulledCollections.freezePeriods as unknown as QouraData["freezePeriods"],
        ),
        payments: mergeCollection(
          latest.payments,
          pulledCollections.payments as unknown as QouraData["payments"],
        ),
        expenses: mergeCollection(
          latest.expenses,
          pulledCollections.expenses as unknown as QouraData["expenses"],
        ),
        attendance: mergeCollection(
          latest.attendance,
          pulledCollections.attendance as unknown as QouraData["attendance"],
        ),
      });
    }

    // 4. Advance checkpoints only after pull, push, and merge succeed
    await writeLastSync(userId, syncStartedAt);
    await writeLastSeq(userId, maxSeq);
  } catch (error) {
    console.warn("Sync failed:", error);
  }
}