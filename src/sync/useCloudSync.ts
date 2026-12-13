import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import type { QouraData } from "@/domain/models";
import { emptySyncState, syncOnce, type SyncState } from "@/sync/syncCore";
import { createSupabaseRemote } from "@/sync/syncEngine";

export type SyncStatus = "off" | "idle" | "syncing" | "error";

interface Options {
  ownerId: string | null;
  enabled: boolean;
  data: QouraData;
  apply: (change: (current: QouraData) => QouraData) => Promise<QouraData>;
}

export function useCloudSync({ ownerId, enabled, data, apply }: Options) {
  const remote = useMemo(() => (ownerId ? createSupabaseRemote(ownerId) : null), [ownerId]);
  const stateKey = `qoura.sync.${ownerId}`;
  const [status, setStatus] = useState<SyncStatus>("off");
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const running = useRef(false);
  const again = useRef(false);
  // Bumped by reset() so an in-flight run cannot save its old position.
  const generation = useRef(0);
  const active = enabled && remote !== null;

  const syncNow = useCallback(async () => {
    if (!active || !remote) return;
    if (running.current) {
      again.current = true;
      return;
    }
    running.current = true;
    setStatus("syncing");
    try {
      do {
        again.current = false;
        const run = generation.current;
        await syncOnce(remote, {
          apply,
          async loadState() {
            const raw = await AsyncStorage.getItem(stateKey);
            return raw ? (JSON.parse(raw) as SyncState) : emptySyncState();
          },
          async saveState(state) {
            if (run === generation.current) {
              await AsyncStorage.setItem(stateKey, JSON.stringify(state));
            }
          },
        });
      } while (again.current);
      setLastSyncedAt(new Date().toISOString());
      setStatus("idle");
    } catch (error) {
      console.warn("Sync failed:", error);
      setStatus("error");
    } finally {
      running.current = false;
    }
  }, [active, apply, remote, stateKey]);

  /** Forget the sync position, so the next run compares everything again. */
  const reset = useCallback(async () => {
    generation.current += 1;
    again.current = true;
    await AsyncStorage.removeItem(stateKey);
  }, [stateKey]);

  // A few seconds after the last local change (also runs once on start).
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => void syncNow(), 5000);
    return () => clearTimeout(timer);
  }, [active, data, syncNow]);

  // When the app returns to the foreground or the connection comes back.
  useEffect(() => {
    if (!active) return;
    const appState = AppState.addEventListener("change", (next) => {
      if (next === "active") void syncNow();
    });
    const unsubscribe = NetInfo.addEventListener((state) => {
      if (state.isConnected) void syncNow();
    });
    return () => {
      appState.remove();
      unsubscribe();
    };
  }, [active, syncNow]);

  return { syncStatus: active ? status : ("off" as const), lastSyncedAt, syncNow, reset };
}
