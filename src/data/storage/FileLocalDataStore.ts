import * as FileSystem from "expo-file-system/legacy";
import type { LocalDataStore } from "@/data/storage/LocalDataStore";

const dataKey = "qoura.data";
const dataFileName = "qoura-data.json";

function dataFileUri(): string {
  if (!FileSystem.documentDirectory) {
    throw new Error("Local document storage is unavailable on this device.");
  }
  return `${FileSystem.documentDirectory}${dataFileName}`;
}

function assertSupportedKey(key: string): void {
  if (key !== dataKey) {
    throw new Error(`Unsupported local data key: ${key}`);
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
      throw new Error(`Stored Qoura data could not be decoded: ${details}`);
    }
  },

  async write<T>(key: string, value: T): Promise<void> {
    assertSupportedKey(key);
    await FileSystem.writeAsStringAsync(dataFileUri(), JSON.stringify(value));
  },

  async remove(key: string): Promise<void> {
    assertSupportedKey(key);
    const uri = dataFileUri();
    const info = await FileSystem.getInfoAsync(uri);
    if (info.exists) {
      await FileSystem.deleteAsync(uri, { idempotent: true });
    }
  },
};

export const QOURA_DATA_STORE_KEY = dataKey;
