import { supabase } from "@/sync/supabase";
import type { RemoteRecord, SyncKind, SyncRemote } from "@/sync/syncCore";

const pageSize = 500;

export function createSupabaseRemote(ownerId: string): SyncRemote | null {
  const client = supabase;
  if (!client) return null;

  // Never send one account's data with another account's session.
  async function assertSession(): Promise<void> {
    const { data, error } = await client!.auth.getSession();
    if (error) throw error;
    if (data.session?.user.id !== ownerId) throw new Error("No active session for this account.");
  }

  return {
    async pull(cursor) {
      await assertSession();
      const { data, error } = await client
        .from("records")
        .select("kind,id,data,updated_at,server_seq")
        .eq("owner_id", ownerId)
        .gt("server_seq", cursor)
        .order("server_seq", { ascending: true })
        .limit(pageSize);
      if (error) throw error;
      return (data ?? []).map(
        (row): RemoteRecord => ({
          kind: row.kind as SyncKind,
          id: row.id,
          updatedAt: row.updated_at,
          data: row.data,
          seq: Number(row.server_seq),
        }),
      );
    },
    async push(records) {
      await assertSession();
      const { error } = await client.from("records").upsert(
        records.map((record) => ({
          owner_id: ownerId,
          kind: record.kind,
          id: record.id,
          data: record.data,
          updated_at: record.updatedAt,
        })),
        { onConflict: "owner_id,kind,id" },
      );
      if (error) throw error;
    },
  };
}
