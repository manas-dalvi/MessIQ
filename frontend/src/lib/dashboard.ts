import type { SessionAttendanceSummaryItem } from "./types.ts";

export const APP_TIMEZONE = "Asia/Kolkata";

export interface DailyAttendancePoint {
  date: string;
  label: string;
  breakfast: number;
  lunch: number;
  dinner: number;
  total: number;
}

/**
 * Return the current calendar date (YYYY-MM-DD) in the application's configured timezone (Asia/Kolkata).
 */
export function getAppTodayIsoDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * Shift a YYYY-MM-DD calendar date by `deltaDays` without local-timezone drift.
 */
export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return utc.toISOString().slice(0, 10);
}

/**
 * Aggregate per-session unique attendance across a continuous 7-day window [dateFrom..dateTo].
 */
export function buildAttendanceTrend(
  sessions: SessionAttendanceSummaryItem[],
  dateFrom: string,
  dateTo: string
): DailyAttendancePoint[] {
  const byDate = new Map<
    string,
    { breakfast: number; lunch: number; dinner: number; total: number }
  >();

  let cursor = dateFrom;
  while (cursor <= dateTo) {
    byDate.set(cursor, { breakfast: 0, lunch: 0, dinner: 0, total: 0 });
    cursor = shiftIsoDate(cursor, 1);
  }

  for (const s of sessions) {
    const bucket = byDate.get(s.session_date);
    if (!bucket) continue;
    if (s.meal_type === "breakfast") bucket.breakfast += s.total_attendance;
    else if (s.meal_type === "lunch") bucket.lunch += s.total_attendance;
    else if (s.meal_type === "dinner") bucket.dinner += s.total_attendance;
    bucket.total += s.total_attendance;
  }

  return Array.from(byDate.entries()).map(([date, counts]) => ({
    date,
    label: date.slice(5), // MM-DD
    ...counts,
  }));
}
