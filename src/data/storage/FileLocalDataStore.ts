import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import type { LocalDataStore } from "@/data/storage/LocalDataStore";

const dataKey = "qoura.data";
const WEB_KEY_PREFIX = "qoura.localStore.";

let currentUserId: string | null = null;

function useWebStorage(): boolean {
  return Platform.OS === "web" || !FileSystem.documentDirectory;
}

function getFileNames(userId: string | null) {
  const suffix = userId ? `.${userId}` : "";
  return {
    dataFileName: `qoura-data${suffix}.json`,
    backupFileName: `qoura-data${suffix}.json.bak`,
    tempFileName: `qoura-data${suffix}.json.tmp`,
  };
}

function getWebKeys(userId: string | null) {
  const { dataFileName, backupFileName } = getFileNames(userId);
  return {
    dataStorageKey: `${WEB_KEY_PREFIX}${dataFileName}`,
    backupStorageKey: `${WEB_KEY_PREFIX}${backupFileName}`,
  };
}

function dataFileUri(userId: string | null = currentUserId): string {
  if (!FileSystem.documentDirectory) {
    throw new Error("Local document storage is unavailable on this device.");
  }
  const { dataFileName } = getFileNames(userId);
  return `${FileSystem.documentDirectory}${dataFileName}`;
}

function backupFileUri(userId: string | null = currentUserId): string {
  if (!FileSystem.documentDirectory) {
    throw new Error("Local document storage is unavailable on this device.");
  }
  const { backupFileName } = getFileNames(userId);
  return `${FileSystem.documentDirectory}${backupFileName}`;
}

function tempFileUri(userId: string | null = currentUserId): string {
  if (!FileSystem.documentDirectory) {
    throw new Error("Local document storage is unavailable on this device.");
  }
  const { tempFileName } = getFileNames(userId);
  return `${FileSystem.documentDirectory}${tempFileName}`;
}

function assertSupportedKey(key: string): void {
  if (key !== dataKey) {
    throw new Error(`Unsupported local data key: ${key}`);
  }
}

async function tryRestoreFromBackup(userId: string | null): Promise<void> {
  if (useWebStorage()) {
    const { dataStorageKey, backupStorageKey } = getWebKeys(userId);
    const backupContents = await AsyncStorage.getItem(backupStorageKey);
    if (backupContents !== null) {
      await AsyncStorage.setItem(dataStorageKey, backupContents);
    }
    return;
  }

  const backupUri = backupFileUri(userId);
  const dataUri = dataFileUri(userId);
  const backupInfo = await FileSystem.getInfoAsync(backupUri);
  if (backupInfo.exists) {
    // Copy backup over corrupted file
    await FileSystem.copyAsync({ from: backupUri, to: dataUri });
  }
}

export function setCurrentUser(userId: string | null): void {
  currentUserId = userId;
}

export function getCurrentUser(): string | null {
  return currentUserId;
}

export function getBackupFileUri(userId: string | null = currentUserId): string {
  return backupFileUri(userId);
}

export async function readBackupRaw(userId: string | null = currentUserId): Promise<unknown | null> {
  if (useWebStorage()) {
    const { backupStorageKey } = getWebKeys(userId);
    const contents = await AsyncStorage.getItem(backupStorageKey);
    if (contents === null) return null;
    return JSON.parse(contents) as unknown;
  }

  const backupUri = backupFileUri(userId);
  const info = await FileSystem.getInfoAsync(backupUri);
  if (!info.exists) {
    return null;
  }
  const contents = await FileSystem.readAsStringAsync(backupUri);
  return JSON.parse(contents) as unknown;
}

export const fileLocalDataStore: LocalDataStore = {
  async read<T>(key: string): Promise<T | null> {
    assertSupportedKey(key);
    if (useWebStorage()) {
      const { dataStorageKey } = getWebKeys(currentUserId);
      const contents = await AsyncStorage.getItem(dataStorageKey);
      if (contents === null) {
        return null;
      }
      try {
        return JSON.parse(contents) as T;
      } catch (error) {
        const details = error instanceof Error ? error.message : "Invalid JSON.";
        await tryRestoreFromBackup(currentUserId);
        throw new Error(
          `Stored Qoura data could not be decoded: ${details}. Attempted restore from backup.`,
        );
      }
    }

    const uri = dataFileUri();
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists) {
      return null;
    }

    const contents = await FileSystem.readAsStringAsync(uri);
    try {
      return JSON.parse(contents) as T;
    } catch (error) {
      const details = error instanceof Error ? error.message : "Invalid JSON.";
      // Try to restore from backup on corruption
      await tryRestoreFromBackup(currentUserId);
      throw new Error(`Stored Qoura data could not be decoded: ${details}. Attempted restore from backup.`);
    }
  },

  async write<T>(key: string, value: T): Promise<void> {
    assertSupportedKey(key);
    const json = JSON.stringify(value);

    if (useWebStorage()) {
      const { dataStorageKey, backupStorageKey } = getWebKeys(currentUserId);
      const existing = await AsyncStorage.getItem(dataStorageKey);
      if (existing !== null) {
        await AsyncStorage.setItem(backupStorageKey, existing);
      }
      await AsyncStorage.setItem(dataStorageKey, json);
      return;
    }

    const dataUri = dataFileUri();
    const backupUri = backupFileUri();
    const tempUri = tempFileUri();

    // 1. Create backup of current file (if exists)
    const dataInfo = await FileSystem.getInfoAsync(dataUri);
    if (dataInfo.exists) {
      await FileSystem.copyAsync({ from: dataUri, to: backupUri });
    }

    // 2. Write to temp file
    await FileSystem.writeAsStringAsync(tempUri, json);

    // 3. Atomic move: rename temp to data file (on same filesystem this is atomic)
    // expo-file-system doesn't have moveAsync, so we copy then delete
    await FileSystem.copyAsync({ from: tempUri, to: dataUri });
    await FileSystem.deleteAsync(tempUri, { idempotent: true });
  },

  async remove(key: string): Promise<void> {
    assertSupportedKey(key);
    if (useWebStorage()) {
      const { dataStorageKey, backupStorageKey } = getWebKeys(currentUserId);
      const existing = await AsyncStorage.getItem(dataStorageKey);
      if (existing !== null) {
        await AsyncStorage.setItem(backupStorageKey, existing);
        await AsyncStorage.removeItem(dataStorageKey);
      }
      return;
    }

    const uri = dataFileUri();
    const info = await FileSystem.getInfoAsync(uri);
    if (info.exists) {
      // Backup before removing
      await FileSystem.copyAsync({ from: uri, to: backupFileUri() });
      await FileSystem.deleteAsync(uri, { idempotent: true });
    }
  },
};

export const QOURA_DATA_STORE_KEY = dataKey;
