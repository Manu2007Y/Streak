const IST_OFFSET_MS = 330 * 60 * 1000; // +05:30
const APP_DAY_START_MINUTES = 330; // 5:30 a.m. IST
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Convert a UTC Date to its Streak app date (`YYYY-MM-DD`).
 * A day runs from 5:30 a.m. to 5:30 a.m. Asia/Kolkata:
 * 05:29 IST belongs to the previous calendar date; 05:30 IST starts the new one.
 */
export function getAppDate(now: Date): string {
  const istShifted = new Date(now.getTime() + IST_OFFSET_MS - APP_DAY_START_MINUTES * 60 * 1000);
  return istShifted.toISOString().slice(0, 10);
}

/** Add `days` (positive or negative) to a `YYYY-MM-DD` date string. */
export function addDays(dateStr: string, days: number): string {
  const ms = Date.parse(`${dateStr}T00:00:00.000Z`) + days * MS_PER_DAY;
  return new Date(ms).toISOString().slice(0, 10);
}

/** List all `YYYY-MM-DD` dates from `start` to `end` inclusive. */
export function listDatesInclusive(start: string, end: string): string[] {
  if (start > end) return [];
  const dates: string[] = [];
  let cursor = start;
  while (cursor <= end) {
    dates.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return dates;
}

/** Return the Monday (`YYYY-MM-DD`) of the week containing `dateStr`. */
export function getMondayOfWeek(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  const day = d.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  return addDays(dateStr, diffToMonday);
}

/** Return the UTC ISO timestamp of the next 5:30 a.m. IST reset after `now`. */
export function getNextResetAt(now: Date): Date {
  const todayApp = getAppDate(now);
  const nextApp = addDays(todayApp, 1);
  // Since appDate `YYYY-MM-DD` starts at `YYYY-MM-DDT00:00:00.000Z` (which is 05:30 IST):
  return new Date(`${nextApp}T00:00:00.000Z`);
}
