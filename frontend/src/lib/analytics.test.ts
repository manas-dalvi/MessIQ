import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildDailyAttendanceSeries,
  buildFeedbackTrendByDate,
  buildMealDistribution,
  buildOperationalInsights,
  buildWasteReportCsv,
  buildWasteTrendByUnit,
  fetchAllPages,
  findHighLowAttendanceDays,
  formatChartDate,
  formatIndianCurrency,
  formatIndianNumber,
  formatQuantityWithUnit,
  getKolkataDateRange,
  getPreviousPeriodRange,
  summarizeDishRatings,
} from "./analytics.ts";
import type {
  AttendanceSummary,
  FeedbackDetailRecord,
  FoodProductionRecord,
  WasteReportSummary,
} from "./types.ts";

describe("analytics date range helpers", () => {
  it("computes today, 7d, 30d, and previous period ranges in Asia/Kolkata", () => {
    const ref = new Date("2026-11-25T10:00:00Z"); // 2026-11-25 15:30 IST
    assert.deepEqual(getKolkataDateRange("today", ref), {
      dateFrom: "2026-11-25",
      dateTo: "2026-11-25",
    });
    assert.deepEqual(getKolkataDateRange("7d", ref), {
      dateFrom: "2026-11-19",
      dateTo: "2026-11-25",
    });
    assert.deepEqual(getKolkataDateRange("30d", ref), {
      dateFrom: "2026-10-27",
      dateTo: "2026-11-25",
    });
    assert.deepEqual(getPreviousPeriodRange("2026-11-19", "2026-11-25"), {
      dateFrom: "2026-11-12",
      dateTo: "2026-11-18",
    });
  });
});

describe("attendance aggregation & distribution", () => {
  it("aggregates daily totals, finds high/low days, and computes meal distribution", () => {
    const summary: AttendanceSummary = {
      total_unique_attendance: 300,
      breakfast_attendance: 90,
      lunch_attendance: 120,
      dinner_attendance: 90,
      swipe_attendance: 290,
      manual_attendance: 10,
      adjusted_attendance: 0,
      sessions: [
        {
          session_id: 1,
          session_date: "2026-11-24",
          meal_type: "breakfast",
          total_attendance: 40,
          swipe_attendance: 38,
          manual_attendance: 2,
          adjusted_attendance: 0,
        },
        {
          session_id: 2,
          session_date: "2026-11-24",
          meal_type: "lunch",
          total_attendance: 60,
          swipe_attendance: 60,
          manual_attendance: 0,
          adjusted_attendance: 0,
        },
        {
          session_id: 3,
          session_date: "2026-11-25",
          meal_type: "dinner",
          total_attendance: 200,
          swipe_attendance: 192,
          manual_attendance: 8,
          adjusted_attendance: 0,
        },
      ],
    };

    const daily = buildDailyAttendanceSeries(summary.sessions);
    assert.equal(daily.length, 2);
    assert.equal(daily[0].total, 100);
    assert.equal(daily[1].total, 200);

    const { highest, lowest } = findHighLowAttendanceDays(daily);
    assert.equal(highest?.date, "2026-11-25");
    assert.equal(lowest?.date, "2026-11-24");

    const dist = buildMealDistribution(summary);
    assert.equal(dist[1].percentage, 40);
  });

  it("handles empty attendance datasets safely", () => {
    assert.deepEqual(buildDailyAttendanceSeries([]), []);
    assert.deepEqual(findHighLowAttendanceDays([]), {
      highest: null,
      lowest: null,
    });
    assert.equal(buildMealDistribution(null)[0].percentage, 0);
  });
});

describe("waste unit separation & feedback aggregation", () => {
  it("keeps kg, liters, and portions strictly separated in waste trends", () => {
    const records: FoodProductionRecord[] = [
      {
        id: 1,
        session_menu_item_id: 10,
        prepared_quantity: "50.00",
        leftover_quantity: "10.00",
        estimated_consumed_quantity: "40.00",
        waste_percentage: "20.00",
        unit: "kg",
        recorded_at: "2026-11-25T08:00:00Z",
        menu_item: { id: 1, name: "Dal", category: "Main" },
        session: { id: 1, session_date: "2026-11-25", meal_type: "lunch" },
      },
      {
        id: 2,
        session_menu_item_id: 11,
        prepared_quantity: "100.00",
        leftover_quantity: "5.00",
        estimated_consumed_quantity: "95.00",
        waste_percentage: "5.00",
        unit: "liters",
        recorded_at: "2026-11-25T08:00:00Z",
        menu_item: { id: 2, name: "Buttermilk", category: "Beverage" },
        session: { id: 1, session_date: "2026-11-25", meal_type: "lunch" },
      },
    ];

    const kgTrend = buildWasteTrendByUnit(records, "kg");
    assert.equal(kgTrend.length, 1);
    assert.equal(kgTrend[0].prepared, 50);
    assert.equal(kgTrend[0].estimatedConsumed, 40);
    assert.equal(kgTrend[0].wastePercentage, 20);

    const literTrend = buildWasteTrendByUnit(records, "liters");
    assert.equal(literTrend.length, 1);
    assert.equal(literTrend[0].prepared, 100);

    assert.deepEqual(buildWasteTrendByUnit(records, "portions"), []);
  });

  it("computes dish rating extremes, feedback trends, and traceable insights", () => {
    const ratings = summarizeDishRatings([
      {
        menu_item_id: 1,
        menu_item_name: "Paneer",
        category: "Main",
        response_count: 10,
        average_rating: "4.60",
      },
      {
        menu_item_id: 2,
        menu_item_name: "Upma",
        category: "Breakfast",
        response_count: 8,
        average_rating: "2.40",
      },
    ]);
    assert.equal(ratings.topRated[0].menu_item_name, "Paneer");
    assert.equal(ratings.lowestRated[0].menu_item_name, "Upma");

    const fbItems: FeedbackDetailRecord[] = [
      {
        id: 1,
        student_id: 1,
        session_id: 1,
        menu_item_id: 1,
        rating: 5,
        comment: "Great",
        submitted_at: "2026-11-25T10:00:00Z",
        student: { id: 1, student_code: "SYN0001", name: "A", department: "CSE", year: 1 },
        session: { id: 1, session_date: "2026-11-25", meal_type: "lunch" },
        menu_item: { id: 1, name: "Paneer", category: "Main" },
      },
      {
        id: 2,
        student_id: 2,
        session_id: 1,
        menu_item_id: 2,
        rating: 3,
        comment: null,
        submitted_at: "2026-11-25T10:05:00Z",
        student: { id: 2, student_code: "SYN0002", name: "B", department: "ECE", year: 2 },
        session: { id: 1, session_date: "2026-11-25", meal_type: "lunch" },
        menu_item: { id: 2, name: "Upma", category: "Breakfast" },
      },
    ];
    const trend = buildFeedbackTrendByDate(fbItems);
    assert.deepEqual(trend, [
      { date: "2026-11-25", responseCount: 2, averageRating: 4 },
    ]);

    const waste: WasteReportSummary = {
      total_records: 1,
      by_unit: [
        {
          unit: "kg",
          record_count: 1,
          prepared_quantity: "50.00",
          leftover_quantity: "15.00",
          estimated_consumed_quantity: "35.00",
          waste_percentage: "30.00",
          total_session_attendance: 100,
          average_waste_per_attendee: "0.15",
        },
      ],
      by_dish: [
        {
          menu_item_id: 2,
          menu_item_name: "Upma",
          category: "Breakfast",
          unit: "kg",
          record_count: 1,
          prepared_quantity: "50.00",
          leftover_quantity: "15.00",
          estimated_consumed_quantity: "35.00",
          waste_percentage: "30.00",
        },
      ],
    };

    const insights = buildOperationalInsights({
      dateFrom: "2026-11-19",
      dateTo: "2026-11-25",
      attendance: null,
      waste,
      feedback: {
        total_responses: 18,
        average_rating: "3.62",
        unique_students_responded: 12,
        unique_sessions_covered: 2,
        by_dish: [
          {
            menu_item_id: 2,
            menu_item_name: "Upma",
            category: "Breakfast",
            response_count: 8,
            average_rating: "2.40",
          },
        ],
      },
    });
    assert.ok(insights.some((i) => i.title.includes("Upma") && i.evidence.includes("2026-11-19 to 2026-11-25")));
  });
});

describe("multi-page pagination & coverage", () => {
  it("aggregates all pages and terminates when total is reached", async () => {
    const calls: number[] = [];
    const res = await fetchAllPages<number>(
      async (page, pageSize) => {
        calls.push(page);
        if (page === 1) {
          return { items: [1, 2], total: 3, page: 1, page_size: pageSize, total_pages: 2 };
        }
        return { items: [3], total: 3, page: 2, page_size: pageSize, total_pages: 2 };
      },
      { pageSize: 2, maxPages: 5 }
    );
    assert.deepEqual(calls, [1, 2]);
    assert.deepEqual(res.items, [1, 2, 3]);
    assert.equal(res.total, 3);
    assert.equal(res.isTruncated, false);
  });

  it("terminates immediately on empty subsequent pages", async () => {
    const calls: number[] = [];
    const res = await fetchAllPages<number>(
      async (page, pageSize) => {
        calls.push(page);
        if (page === 1) {
          return { items: [10], total: 5, page: 1, page_size: pageSize, total_pages: 3 };
        }
        return { items: [], total: 5, page, page_size: pageSize, total_pages: 3 };
      },
      { pageSize: 2, maxPages: 5 }
    );
    assert.deepEqual(calls, [1, 2]);
    assert.deepEqual(res.items, [10]);
    assert.equal(res.isTruncated, true);
  });

  it("marks isTruncated=true when bounded by maxPages", async () => {
    const res = await fetchAllPages<number>(
      async (page, pageSize) => ({
        items: [page],
        total: 10,
        page,
        page_size: pageSize,
        total_pages: 10,
      }),
      { pageSize: 1, maxPages: 2 }
    );
    assert.equal(res.pagesFetched, 2);
    assert.deepEqual(res.items, [1, 2]);
    assert.equal(res.isTruncated, true);
  });
});

describe("KPI formatting helpers", () => {
  it("formats Indian numbers, INR currency, quantities with unit spaces, and chart dates", () => {
    assert.equal(formatIndianNumber(14669.62), "14,669.62");
    assert.equal(formatIndianNumber("2752"), "2,752");
    assert.equal(formatIndianNumber(null), "—");

    assert.equal(formatIndianCurrency("66500.00"), "₹66,500.00");
    assert.equal(formatIndianCurrency(123456.7), "₹1,23,456.70");
    assert.equal(formatIndianCurrency(undefined), "—");

    assert.equal(formatQuantityWithUnit("14669.62", "portions"), "14,669.62 portions");
    assert.equal(formatQuantityWithUnit(1685.8, "kg"), "1,685.8 kg");

    assert.equal(formatChartDate("2026-11-24"), "24 Nov");
    assert.equal(formatChartDate("2026-01-05"), "5 Jan");
  });
});

describe("buildWasteReportCsv", () => {
  it("exports unit-separated summaries, meal breakdown, and dish waste per attendee", () => {
    const csv = buildWasteReportCsv(
      {
        total_records: 2,
        by_unit: [
          {
            unit: "kg",
            record_count: 1,
            prepared_quantity: "50.00",
            leftover_quantity: "5.00",
            estimated_consumed_quantity: "45.00",
            waste_percentage: "10.00",
            total_session_attendance: 100,
            average_waste_per_attendee: "0.0500",
          },
        ],
        by_meal: [
          {
            meal_type: "lunch",
            unit: "kg",
            record_count: 1,
            prepared_quantity: "50.00",
            leftover_quantity: "5.00",
            estimated_consumed_quantity: "45.00",
            waste_percentage: "10.00",
            attendance_count: 100,
            waste_per_attendee: "0.0500",
          },
        ],
        by_dish: [
          {
            menu_item_id: 1,
            menu_item_name: "Jeera Rice",
            category: "Rice",
            unit: "kg",
            record_count: 1,
            prepared_quantity: "50.00",
            leftover_quantity: "5.00",
            estimated_consumed_quantity: "45.00",
            waste_percentage: "10.00",
            attendance_count: 100,
            waste_per_attendee: "0.0500",
          },
        ],
      },
      "2026-11-01 to 2026-11-29"
    );
    const lines = csv.split("\n");
    assert.equal(lines.length, 4);
    assert.match(lines[0], /Date Range.*Est\. Consumed Qty \(Derived\).*Attendance Count,Waste Per Attendee/);
    assert.match(lines[2], /"2026-11-01 to 2026-11-29","Meal Breakdown","lunch","","kg","50\.00","45\.00","5\.00","10\.00","100","0\.0500"/);
    assert.match(lines[3], /"2026-11-01 to 2026-11-29","Dish Breakdown","","Jeera Rice","kg","50\.00","45\.00","5\.00","10\.00","100","0\.0500"/);
  });
});

