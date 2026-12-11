export function dateInputValue(date: Date): string {
  if (!Number.isFinite(date.getTime())) {
    throw new Error("Cannot format an invalid date.");
  }
  return date.toISOString().slice(0, 10);
}

export function parseDateInput(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }
  return parsed;
}

export function addDaysToDate(date: Date, days: number): Date {
  if (!Number.isFinite(date.getTime()) || !Number.isInteger(days)) {
    throw new Error("A valid date and whole number of days are required.");
  }
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}
