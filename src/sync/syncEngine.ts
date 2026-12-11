import { supabase, isSyncConfigured } from "@/sync/supabase";
import type { QouraData } from "@/domain/models";
import { fileLocalDataStore } from "@/data/storage/FileLocalDataStore";

const LAST_SYNC_KEY = "qoura.lastSync";

interface LastSyncData {
  timestamp: string;
}

async function readLastSync(): Promise<string | null> {
  try {
    const stored = await fileLocalDataStore.read<LastSyncData>(LAST_SYNC_KEY);
    return stored?.timestamp ?? null;
  } catch {
    return null;
  }
}

async function writeLastSync(timestamp: string): Promise<void> {
  await fileLocalDataStore.write(LAST_SYNC_KEY, { timestamp });
}

function isNewer(a: string, b: string): boolean {
  return Date.parse(a) > Date.parse(b);
}

type SyncRow = Record<string, unknown> & { id: string; updatedAt: string; deletedAt?: string | null };
type RemoteRow = Record<string, unknown> & { id: string; updated_at: string; deleted_at?: string | null };

async function pushTable(table: string, rows: SyncRow[], lastSync: string): Promise<void> {
  if (!supabase) return;
  const toPush = rows.filter((row) => isNewer(row.updatedAt, lastSync));
  if (toPush.length === 0) return;

  const payload = toPush.map((row) => {
    const { deletedAt, ...rest } = row;
    return deletedAt ? { ...rest, deleted_at: deletedAt } : rest;
  });

  const { error } = await supabase.from(table).upsert(payload, { onConflict: "id" });
  if (error) throw error;
}

async function pullTable(
  table: string,
  localRows: SyncRow[],
  lastSync: string,
  merge: (local: SyncRow, remote: RemoteRow) => SyncRow,
): Promise<SyncRow[]> {
  if (!supabase) return localRows;
  const { data: remoteRows, error } = await supabase
    .from(table)
    .select("*")
    .gt("updated_at", lastSync);

  if (error) throw error;
  if (!remoteRows || remoteRows.length === 0) return localRows;

  const localById = new Map(localRows.map((row) => [row.id, row]));
  const merged = new Map<string, SyncRow>();

  for (const local of localRows) {
    merged.set(local.id, local);
  }

  for (const remote of remoteRows as RemoteRow[]) {
    const local = localById.get(remote.id);
    if (!local) {
      const { deleted_at, updated_at, ...rest } = remote;
      merged.set(remote.id, {
        ...rest,
        id: remote.id,
        updatedAt: updated_at,
        deletedAt: deleted_at ?? null,
      });
    } else {
      if (isNewer(remote.updated_at, local.updatedAt)) {
        const { deleted_at, updated_at, ...rest } = remote;
        merged.set(remote.id, {
          ...rest,
          id: remote.id,
          updatedAt: updated_at,
          deletedAt: deleted_at ?? null,
        });
      }
    }
  }

  return Array.from(merged.values());
}

export async function runSync(getData: () => QouraData, setData: (data: QouraData) => void): Promise<void> {
  if (!isSyncConfigured) return;

  const data = getData();
  const syncEnabled = data.settings.weeklyReminderEnabled;
  if (!syncEnabled) return;

  const lastSync = (await readLastSync()) || new Date(0).toISOString();
  const now = new Date().toISOString();

  try {
    await pushTable("gyms", [data.gym] as unknown as SyncRow[], lastSync);
    await pushTable("members", data.members as unknown as SyncRow[], lastSync);
    await pushTable("membership_plans", data.membershipPlans as unknown as SyncRow[], lastSync);
    await pushTable("subscriptions", data.subscriptions as unknown as SyncRow[], lastSync);
    await pushTable("freeze_periods", data.freezePeriods as unknown as SyncRow[], lastSync);
    await pushTable("payments", data.payments as unknown as SyncRow[], lastSync);
    await pushTable("expenses", data.expenses as unknown as SyncRow[], lastSync);
    await pushTable("attendance", data.attendance as unknown as SyncRow[], lastSync);
    await pushTable("notifications", data.notifications as unknown as SyncRow[], lastSync);

    const pulledMembers = await pullTable("members", data.members as unknown as SyncRow[], lastSync, (local, remote) =>
      isNewer(remote.updated_at, local.updatedAt) ? { ...remote, updatedAt: remote.updated_at, deletedAt: remote.deleted_at ?? null } : local,
    );
    const pulledPlans = await pullTable("membership_plans", data.membershipPlans as unknown as SyncRow[], lastSync, (local, remote) =>
      isNewer(remote.updated_at, local.updatedAt) ? { ...remote, updatedAt: remote.updated_at, deletedAt: remote.deleted_at ?? null } : local,
    );
    const pulledSubscriptions = await pullTable("subscriptions", data.subscriptions as unknown as SyncRow[], lastSync, (local, remote) =>
      isNewer(remote.updated_at, local.updatedAt) ? { ...remote, updatedAt: remote.updated_at, deletedAt: remote.deleted_at ?? null } : local,
    );
    const pulledFreezes = await pullTable("freeze_periods", data.freezePeriods as unknown as SyncRow[], lastSync, (local, remote) =>
      isNewer(remote.updated_at, local.updatedAt) ? { ...remote, updatedAt: remote.updated_at, deletedAt: remote.deleted_at ?? null } : local,
    );
    const pulledPayments = await pullTable("payments", data.payments as unknown as SyncRow[], lastSync, (local, remote) =>
      isNewer(remote.updated_at, local.updatedAt) ? { ...remote, updatedAt: remote.updated_at, deletedAt: remote.deleted_at ?? null } : local,
    );
    const pulledExpenses = await pullTable("expenses", data.expenses as unknown as SyncRow[], lastSync, (local, remote) =>
      isNewer(remote.updated_at, local.updatedAt) ? { ...remote, updatedAt: remote.updated_at, deletedAt: remote.deleted_at ?? null } : local,
    );
    const pulledAttendance = await pullTable("attendance", data.attendance as unknown as SyncRow[], lastSync, (local, remote) =>
      isNewer(remote.updated_at, local.updatedAt) ? { ...remote, updatedAt: remote.updated_at, deletedAt: remote.deleted_at ?? null } : local,
    );
    const pulledNotifications = await pullTable("notifications", data.notifications as unknown as SyncRow[], lastSync, (local, remote) =>
      isNewer(remote.updated_at, local.updatedAt) ? { ...remote, updatedAt: remote.updated_at, deletedAt: remote.deleted_at ?? null } : local,
    );

    const { data: remoteGym, error: gymError } = supabase ? await supabase.from("gyms").select("*").single() : { data: null, error: null };
    let mergedGym = data.gym;
    if (!gymError && remoteGym && isNewer(remoteGym.updated_at, data.gym.updatedAt)) {
      mergedGym = { ...remoteGym, updatedAt: remoteGym.updated_at, deletedAt: remoteGym.deleted_at ?? null };
    }

    setData({
      ...data,
      gym: mergedGym,
      members: pulledMembers as unknown as QouraData["members"],
      membershipPlans: pulledPlans as unknown as QouraData["membershipPlans"],
      subscriptions: pulledSubscriptions as unknown as QouraData["subscriptions"],
      freezePeriods: pulledFreezes as unknown as QouraData["freezePeriods"],
      payments: pulledPayments as unknown as QouraData["payments"],
      expenses: pulledExpenses as unknown as QouraData["expenses"],
      attendance: pulledAttendance as unknown as QouraData["attendance"],
      notifications: pulledNotifications as unknown as QouraData["notifications"],
    });

    await writeLastSync(now);
  } catch (error) {
    console.warn("Sync failed:", error);
  }
}