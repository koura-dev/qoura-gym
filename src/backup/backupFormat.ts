import { migrateQouraData } from "@/data/schema/migrateQouraData";
import type { QouraData } from "@/domain/models";
import { assertQouraData } from "@/domain/validation";

export interface QouraBackupEnvelope {
  appId: "qoura";
  backupVersion: 1;
  schemaVersion: number;
  createdAt: string;
  data: QouraData;
}

export function createQouraBackupEnvelope(
  data: QouraData,
  createdAt = new Date(),
): QouraBackupEnvelope {
  assertQouraData(data);
  if (!Number.isFinite(createdAt.getTime())) {
    throw new Error("Backup creation date is invalid.");
  }
  return {
    appId: "qoura",
    backupVersion: 1,
    schemaVersion: data.schemaVersion,
    createdAt: createdAt.toISOString(),
    data,
  };
}

export function serializeQouraBackup(
  data: QouraData,
  createdAt = new Date(),
): string {
  return JSON.stringify(createQouraBackupEnvelope(data, createdAt), null, 2);
}

export function parseQouraBackup(contents: string): QouraData {
  let decoded: unknown;
  try {
    decoded = JSON.parse(contents);
  } catch (error) {
    const details = error instanceof Error ? error.message : "Invalid JSON.";
    throw new Error(`The selected file is not valid JSON: ${details}`);
  }
  if (typeof decoded !== "object" || decoded === null || Array.isArray(decoded)) {
    throw new Error("The selected file is not a supported Qoura backup.");
  }

  const envelope = decoded as Record<string, unknown>;
  const data = envelope.data;
  const createdAt = envelope.createdAt ?? envelope.exportedAt;
  if (
    envelope.appId !== "qoura" ||
    envelope.backupVersion !== 1 ||
    !Number.isInteger(envelope.schemaVersion ?? (data as { schemaVersion?: unknown } | null)?.schemaVersion) ||
    typeof createdAt !== "string" ||
    !Number.isFinite(Date.parse(createdAt)) ||
    typeof data !== "object" ||
    data === null ||
    Array.isArray(data)
  ) {
    throw new Error("The selected file is not a supported Qoura backup.");
  }

  const sourceSchemaVersion = (data as { schemaVersion?: unknown }).schemaVersion;
  if (
    envelope.schemaVersion !== undefined &&
    envelope.schemaVersion !== sourceSchemaVersion
  ) {
    throw new Error("Backup schema version does not match its data.");
  }

  const migrated = migrateQouraData(data);
  assertQouraData(migrated);
  return migrated;
}

export function createQouraBackupFilename(date = new Date()): string {
  if (!Number.isFinite(date.getTime())) {
    throw new Error("Backup filename date is invalid.");
  }
  const pad = (value: number) => String(value).padStart(2, "0");
  return `Qoura_Backup_${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}-${pad(date.getMinutes())}.json`;
}
