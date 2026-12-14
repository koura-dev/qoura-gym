import { AppState, AppStateStatus } from "react-native";
import NetInfo, { NetInfoState, NetInfoSubscription } from "@react-native-community/netinfo";
import { runSync } from "@/sync/syncEngine";
import type { QouraData } from "@/domain/models";

let getDataFn: () => QouraData = () => { throw new Error("getData not initialized"); };
let setDataFn: (data: QouraData) => void = () => { throw new Error("setData not initialized"); };

let lastWriteTime = 0;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let netInfoUnsubscribe: NetInfoSubscription | null = null;
let appStateUnsubscribe: { remove: () => void } | null = null;
let isSyncing = false;

function getData(): QouraData {
  return getDataFn();
}

function setData(data: QouraData): void {
  setDataFn(data);
}

export function initSyncTriggers(
  getDataFnNew: () => QouraData,
  setDataFnNew: (data: QouraData) => void,
): () => void {
  getDataFn = getDataFnNew;
  setDataFn = setDataFnNew;

  // Trigger an initial sync as soon as data & auth are ready
  void triggerSync();

  // 1. Trigger sync when connection comes back
  netInfoUnsubscribe = NetInfo.addEventListener((state: NetInfoState) => {
    if (state.isConnected === true && state.isInternetReachable !== false) {
      void triggerSync();
    }
  });

  // 2. Trigger sync when app returns to foreground
  appStateUnsubscribe = AppState.addEventListener("change", (nextAppState: AppStateStatus) => {
    if (nextAppState === "active") {
      void triggerSync();
    }
  });

  // Return cleanup function
  return () => {
    if (netInfoUnsubscribe) {
      netInfoUnsubscribe();
      netInfoUnsubscribe = null;
    }
    if (appStateUnsubscribe) {
      appStateUnsubscribe.remove();
      appStateUnsubscribe = null;
    }
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
  };
}

export function notifyLocalWrite(): void {
  lastWriteTime = Date.now();
  if (debounceTimer) {
    clearTimeout(debounceTimer);
  }
  // 3. Trigger sync 5 seconds after last local write (debounced)
  debounceTimer = setTimeout(() => {
    triggerSync();
  }, 5000);
}

async function triggerSync(): Promise<void> {
  if (isSyncing) return;
  isSyncing = true;
  try {
    await runSync(getData, setData);
  } catch {
    // Silent failure - retry on next trigger
  } finally {
    isSyncing = false;
  }
}