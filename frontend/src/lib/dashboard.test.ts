import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildAttendanceTrend,
  getAppTodayIsoDate,
  shiftIsoDate,
} from "./dashboard.ts";
import type { SessionAttendanceSummaryItem } from "./types.ts";

describe("dashboard date & trend helpers", () => {
  it("computes Asia/Kolkata ISO date dynamically", () => {
    // 2026-11-25T19:00:00Z is 2026-11-26T00:30:00+05:30 in IST
    const utcEvening = new Date("2026-11-25T19:00:00Z");
    assert.equal(getAppTodayIsoDate(utcEvening), "2026-11-26");
    assert.equal(shiftIsoDate("2026-11-26", -6), "2026-11-20");
  });

  it("builds a continuous 7-day trend with 0 for empty days and aggregates multiple meals per day", () => {
    const sessions: SessionAttendanceSummaryItem[] = [
      {
        session_id: 1,
        session_date: "2026-11-20",
        meal_type: "breakfast",
        total_attendance: 120,
        swipe_attendance: 118,
        manual_attendance: 2,
        adjusted_attendance: 0,
      },
      {
        session_id: 2,
        session_date: "2026-11-20",
        meal_type: "lunch",
        total_attendance: 165,
        swipe_attendance: 165,
        manual_attendance: 0,
        adjusted_attendance: 0,
      },
      {
        session_id: 3,
        session_date: "2026-11-24",
        meal_type: "dinner",
        total_attendance: 140,
        swipe_attendance: 139,
        manual_attendance: 1,
        adjusted_attendance: 0,
      },
    ];

    const trend = buildAttendanceTrend(sessions, "2026-11-20", "2026-11-26");
    assert.equal(trend.length, 7);
    assert.deepEqual(trend[0], {
      date: "2026-11-20",
      label: "11-20",
      breakfast: 120,
      lunch: 165,
      dinner: 0,
      total: 285,
    });
    assert.equal(trend[1].total, 0);
    assert.equal(trend[4].dinner, 140);
    assert.equal(trend[6].date, "2026-11-26");
    assert.equal(trend[6].total, 0);
  });
});
