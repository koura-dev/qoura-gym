import type { QouraData } from "@/domain/models";

export interface BackupService {
  exportData(): Promise<QouraData>;
  restoreData(data: QouraData): Promise<void>;
}
