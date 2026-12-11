import type { AttendanceRecord } from "@/domain/models";

const duplicateWindowMilliseconds = 2 * 60 * 60 * 1000;

export type AttendanceRegistrationResult =
  | { status: "registered"; record: AttendanceRecord }
  | {
      status: "duplicate";
      lastCheckIn: AttendanceRecord;
      nextAllowedAt: string;
    };

export function registerAttendance(
  records: readonly AttendanceRecord[],
  input: Pick<AttendanceRecord, "id" | "memberId" | "source">,
  now: Date = new Date(),
): AttendanceRegistrationResult {
  if (!input.id || !input.memberId) {
    throw new Error("Attendance record ID and member ID are required.");
  }
  const nowTime = now.getTime();
  if (!Number.isFinite(nowTime)) {
    throw new Error("Attendance time is invalid.");
  }

  const memberRecords = records
    .filter((record) => record.memberId === input.memberId)
    .map((record) => {
      const checkedInTime = Date.parse(record.checkedInAt);
      if (!Number.isFinite(checkedInTime)) {
        throw new Error(`Invalid attendance time: ${record.id}`);
      }
      return { record, checkedInTime };
    })
    .sort((left, right) => right.checkedInTime - left.checkedInTime);

  const last = memberRecords[0];
  if (last && nowTime - last.checkedInTime < duplicateWindowMilliseconds) {
    return {
      status: "duplicate",
      lastCheckIn: last.record,
      nextAllowedAt: new Date(last.checkedInTime + duplicateWindowMilliseconds).toISOString(),
    };
  }

  const timestamp = now.toISOString();
  return {
    status: "registered",
    record: { ...input, checkedInAt: timestamp, updatedAt: timestamp, deletedAt: null },
  };
}

export function countAttendanceForDay(records: AttendanceRecord[], day: string): number {
  return records.filter((record) => record.checkedInAt.slice(0, 10) === day).length;
}
