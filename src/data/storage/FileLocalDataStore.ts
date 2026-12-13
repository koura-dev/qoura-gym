import * as FileSystem from "expo-file-system/legacy";
import type { LocalDataStore } from "@/data/storage/LocalDataStore";

const dataKey = "qoura.data";

function fileUri(fileName: string): string {
  if (!FileSystem.documentDirectory) {
    throw new Error("Local document storage is unavailable on this device.");
  }
  return `${FileSystem.documentDirectory}${fileName}`;
}

function assertSupportedKey(key: string): void {
  if (key !== dataKey) {
    throw new Error(`Unsupported local data key: ${key}`);
  }
}

async function tryRestoreFromBackup(dataUri: string, backupUri: string): Promise<void> {
  const backupInfo = await FileSystem.getInfoAsync(backupUri);
  if (backupInfo.exists) {
    // Copy backup over corrupted file
    await FileSystem.copyAsync({ from: backupUri, to: dataUri });
  }
}

/** `name` is the file name without extension; each account has its own file. */
export function createFileLocalDataStore(name: string) {
  const dataUri = () => fileUri(`${name}.json`);
  const backupUri = () => fileUri(`${name}.json.bak`);
  const tempUri = () => fileUri(`${name}.json.tmp`);

  return {
    async read<T>(key: string): Promise<T | null> {
      assertSupportedKey(key);
      const uri = dataUri();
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
        await tryRestoreFromBackup(uri, backupUri());
        throw new Error(`Stored Qoura data could not be decoded: ${details}. Attempted restore from backup.`);
      }
    },

    async write<T>(key: string, value: T): Promise<void> {
      assertSupportedKey(key);
      const target = dataUri();
      const temp = tempUri();

      // 1. Keep a copy of the current file
      const dataInfo = await FileSystem.getInfoAsync(target);
      if (dataInfo.exists) {
        await FileSystem.copyAsync({ from: target, to: backupUri() });
      }

      // 2. Write a temp file, then rename it over the data file in one step
      await FileSystem.writeAsStringAsync(temp, JSON.stringify(value));
      await FileSystem.moveAsync({ from: temp, to: target });
    },

    async readBackup(): Promise<unknown | null> {
      const info = await FileSystem.getInfoAsync(backupUri());
      if (!info.exists) return null;
      return JSON.parse(await FileSystem.readAsStringAsync(backupUri()));
    },

    async remove(key: string): Promise<void> {
      assertSupportedKey(key);
      const uri = dataUri();
      const info = await FileSystem.getInfoAsync(uri);
      if (info.exists) {
        // Backup before removing
        await FileSystem.copyAsync({ from: uri, to: backupUri() });
        await FileSystem.deleteAsync(uri, { idempotent: true });
      }
    },
  } satisfies LocalDataStore & { readBackup(): Promise<unknown | null> };
}

export const QOURA_DATA_STORE_KEY = dataKey;
