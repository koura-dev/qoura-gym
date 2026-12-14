import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import {
  createQouraBackupFilename,
  parseQouraBackup,
  serializeQouraBackup,
} from "@/backup/backupFormat";
import type { QouraData } from "@/domain/models";

export async function createLocalQouraBackupFile(
  data: QouraData,
  createdAt = new Date(),
): Promise<{ uri: string; filename: string }> {
  if (!FileSystem.cacheDirectory) {
    throw new Error("Temporary file storage is unavailable on this device.");
  }
  const filename = createQouraBackupFilename(createdAt);
  const uri = `${FileSystem.cacheDirectory}${filename}`;
  await FileSystem.writeAsStringAsync(uri, serializeQouraBackup(data, createdAt));
  return { uri, filename };
}

export async function exportQouraBackup(data: QouraData): Promise<void> {
  const { uri } = await createLocalQouraBackupFile(data);
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error("The system share sheet is unavailable on this device.");
  }
  await Sharing.shareAsync(uri, {
    mimeType: "application/json",
    dialogTitle: "Qoura backup",
    UTI: "public.json",
  });
}

export async function importQouraBackup(): Promise<QouraData | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: "application/json",
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled) {
    return null;
  }
  const selectedFile = result.assets[0];
  if (!selectedFile?.uri) {
    throw new Error("The selected backup file could not be opened.");
  }

  const contents = await FileSystem.readAsStringAsync(selectedFile.uri);
  return parseQouraBackup(contents);
}
