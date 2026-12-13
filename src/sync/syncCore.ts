// Pure sync logic: no React Native or Supabase imports, so it runs under node tests.
import type { QouraData } from "@/domain/models";
import { assertQouraData } from "@/domain/validation";

// Parents come before children so a partly uploaded batch is still consistent.
// Notifications and settings are derived or per device and are not synced.
const collections = [
  "membershipPlans",
  "members",
  "subscriptions",
  "freezePeriods",
  "payments",
  "expenses",
  "attendance",
] as const;

export type SyncKind = "gym" | (typeof collections)[number];

export interface SyncRecord {
  kind: SyncKind;
  id: string;
  updatedAt: string;
  data: { id: string; updatedAt: string };
}

export type RemoteRecord = SyncRecord & { seq: number };

export interface SyncState {
  cursor: number;
  /** "kind/id" -> updatedAt of the version known to be on the server. */
  synced: Record<string, string>;
}

export interface SyncRemote {
  /** Rows with seq greater than the cursor, ordered by seq, at most one page. */
  pull(cursor: number): Promise<RemoteRecord[]>;
  push(records: SyncRecord[]): Promise<void>;
}

export interface SyncHost {
  /** Applies `change` to the latest data, saves it to disk and returns the result. */
  apply(change: (current: QouraData) => QouraData): Promise<QouraData>;
  loadState(): Promise<SyncState>;
  saveState(state: SyncState): Promise<void>;
}

export const emptySyncState = (): SyncState => ({ cursor: 0, synced: {} });

const keyOf = (record: { kind: SyncKind; id: string }) => `${record.kind}/${record.id}`;

export function listRecords(data: QouraData): SyncRecord[] {
  const toRecord = (kind: SyncKind, item: { id: string; updatedAt: string }): SyncRecord => ({
    kind,
    id: item.id,
    updatedAt: item.updatedAt,
    data: item,
  });
  return [
    toRecord("gym", data.gym),
    ...collections.flatMap((kind) => data[kind].map((item) => toRecord(kind, item))),
  ];
}

/** Newest edit wins. Returns the same object when the server has nothing new. */
export function mergeRemote(
  current: QouraData,
  remote: RemoteRecord[],
  state: SyncState,
): QouraData {
  const local = new Map(listRecords(current).map((record) => [keyOf(record), record]));
  const incoming = new Map<string, RemoteRecord>();
  for (const record of remote) {
    const key = keyOf(record);
    const mine = local.get(key);
    // A device that never synced holds a placeholder gym, so the cloud gym wins.
    const placeholderGym = record.kind === "gym" && state.synced[key] === undefined;
    if (!mine || placeholderGym || Date.parse(record.updatedAt) > Date.parse(mine.updatedAt)) {
      incoming.set(key, record);
    }
  }
  if (incoming.size === 0) return current;

  const next = { ...current } as QouraData;
  for (const record of incoming.values()) {
    if (record.kind === "gym") {
      next.gym = record.data as QouraData["gym"];
    }
  }
  for (const kind of collections) {
    const changed = [...incoming.values()].filter((record) => record.kind === kind);
    if (changed.length === 0) continue;
    const byId = new Map<string, { id: string }>(current[kind].map((item) => [item.id, item]));
    for (const record of changed) byId.set(record.id, record.data);
    (next as unknown as Record<string, unknown>)[kind] = [...byId.values()];
  }
  assertQouraData(next);
  return next;
}

export async function syncOnce(
  remote: SyncRemote,
  host: SyncHost,
  pageSize = 500,
): Promise<void> {
  const state = await host.loadState();

  const pulled: RemoteRecord[] = [];
  let cursor = state.cursor;
  for (;;) {
    const page = await remote.pull(cursor);
    if (page.length === 0) break;
    pulled.push(...page);
    cursor = page[page.length - 1].seq;
  }

  const data = await host.apply((current) => mergeRemote(current, pulled, state));

  const synced = { ...state.synced };
  const local = new Map(listRecords(data).map((record) => [keyOf(record), record]));
  for (const record of pulled) {
    const key = keyOf(record);
    if (local.get(key)?.updatedAt === record.data.updatedAt) synced[key] = record.data.updatedAt;
  }
  await host.saveState({ cursor, synced });

  const pending = [...local.values()].filter((record) => synced[keyOf(record)] !== record.updatedAt);
  for (let start = 0; start < pending.length; start += pageSize) {
    const batch = pending.slice(start, start + pageSize);
    await remote.push(batch);
    for (const record of batch) synced[keyOf(record)] = record.updatedAt;
    await host.saveState({ cursor, synced });
  }
}
