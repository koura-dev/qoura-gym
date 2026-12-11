import * as FileSystem from "expo-file-system/legacy";
import type { LocalDataStore } from "@/data/storage/LocalDataStore";

const dataKey = "qoura.data";
const dataFileName = "qoura-data.json";
const backupFileName = "qoura-data.json.bak";
const tempFileName = "qoura-data.json.tmp";

function dataFileUri(): string {
  if (!FileSystem.documentDirectory) {
    throw new Error("Local document storage is unavailable on this device.");
  }
  return `${FileSystem.documentDirectory}${dataFileName}`;
}

function backupFileUri(): string {
  if (!FileSystem.documentDirectory) {
    throw new Error("Local document storage is unavailable on this device.");
  }
  return `${FileSystem.documentDirectory}${backupFileName}`;
}

function tempFileUri(): string {
  if (!FileSystem.documentDirectory) {
    throw new Error("Local document storage is unavailable on this device.");
  }
  return `${FileSystem.documentDirectory}${tempFileName}`;
}

function assertSupportedKey(key: string): void {
  if (key !== dataKey) {
    throw new Error(`Unsupported local data key: ${key}`);
  }
}

async function tryRestoreFromBackup(): Promise<void> {
  const backupUri = backupFileUri();
  const dataUri = dataFileUri();
  const backupInfo = await FileSystem.getInfoAsync(backupUri);
  if (backupInfo.exists) {
    // Copy backup over corrupted file
    await FileSystem.copyAsync({ from: backupUri, to: dataUri });
  }
}

export const fileLocalDataStore: LocalDataStore = {
  async read<T>(key: string): Promise<T | null> {
    assertSupportedKey(key);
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
      await tryRestoreFromBackup();
      throw new Error(`Stored Qoura data could not be decoded: ${details}. Attempted restore from backup.`);
    }
  },

  async write<T>(key: string, value: T): Promise<void> {
    assertSupportedKey(key);
    const dataUri = dataFileUri();
    const backupUri = backupFileUri();
    const tempUri = tempFileUri();

    // 1. Create backup of current file (if exists)
    const dataInfo = await FileSystem.getInfoAsync(dataUri);
    if (dataInfo.exists) {
      await FileSystem.copyAsync({ from: dataUri, to: backupUri });
    }

    // 2. Write to temp file
    const json = JSON.stringify(value);
    await FileSystem.writeAsStringAsync(tempUri, json);

    // 3. Atomic move: rename temp to data file (on same filesystem this is atomic)
    // expo-file-system doesn't have moveAsync, so we copy then delete
    await FileSystem.copyAsync({ from: tempUri, to: dataUri });
    await FileSystem.deleteAsync(tempUri, { idempotent: true });
  },

  async remove(key: string): Promise<void> {
    assertSupportedKey(key);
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
