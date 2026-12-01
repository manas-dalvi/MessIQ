"use client";

import { useMemo, useState } from "react";

import {
  type DailyAttendancePoint,
  type DailyWastePoint,
  type MealDistributionItem,
  type MeasurementUnit,
  type OperationalInsight,
  buildWasteReportCsv,
  formatChartDate,
  formatIndianCurrency,
  formatIndianNumber,
  formatQuantityWithUnit,
} from "@/lib/analytics";
import type {
  AttendanceSummary,
  FeedbackSummary,
  MenuAttendanceFeedbackSummary,
  ProcurementSummary,
  WasteReportSummary,
} from "@/lib/types";

export interface AdminAnalyticsViewProps {
  dateFrom: string;
  dateTo: string;
  attendance: AttendanceSummary | null;
  prevAttendance: AttendanceSummary | null;
  attendanceDeltaPct: number | null;
  procurement: ProcurementSummary | null;
  feedbackSummary: FeedbackSummary | null;
  waste: WasteReportSummary | null;
  dailyAttendance: DailyAttendancePoint[];
  highLowDays: {
    highest: DailyAttendancePoint | null;
    lowest: DailyAttendancePoint | null;
  };
  mealDistribution: MealDistributionItem[];
  dishRatingSummary: {
    topRated: { menu_item_id: number; menu_item_name: string; average_rating: string; response_count: number }[];
    lowestRated: { menu_item_id: number; menu_item_name: string; average_rating: string; response_count: number }[];
  };
  insights: OperationalInsight[];
  activeUnit: MeasurementUnit;
  setActiveUnit: (unit: MeasurementUnit) => void;
  wasteTrend: DailyWastePoint[];
  unitDishes: WasteReportSummary["by_dish"];
  menuAttendanceFeedback: MenuAttendanceFeedbackSummary | null;
}

function formatMealLabel(mealType: string): string {
  return mealType.charAt(0).toUpperCase() + mealType.slice(1);
}

export function AdminAnalyticsView({
  dateFrom,
  dateTo,
  attendance,
  prevAttendance,
  attendanceDeltaPct,
  procurement,
  feedbackSummary,
  waste,
  dailyAttendance,
  highLowDays,
  mealDistribution,
  dishRatingSummary,
  insights,
  activeUnit,
  setActiveUnit,
  wasteTrend,
  unitDishes,
  menuAttendanceFeedback,
}: AdminAnalyticsViewProps) {
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);

  const maxDailyAtt = Math.max(1, ...dailyAttendance.map((d) => d.total));
  const yMax = Math.max(10, Math.ceil(maxDailyAtt / 50) * 50);
  const yTicks = [
    yMax,
    Math.round(yMax * 0.75),
    Math.round(yMax * 0.5),
    Math.round(yMax * 0.25),
    0,
  ];

  const hoveredDay = useMemo(
    () => dailyAttendance.find((d) => d.date === hoveredDate) ?? null,
    [dailyAttendance, hoveredDate]
  );
  const maxMealAtt = Math.max(1, ...mealDistribution.map((m) => m.count));

  // Sentiment Breakdown (Positive 4-5★ vs Neutral 3★ vs Critical 1-2★)
  const sentimentStats = useMemo(() => {
    if (!feedbackSummary || !feedbackSummary.rating_distribution || feedbackSummary.total_responses === 0) {
      return { positivePct: 0, neutralPct: 0, criticalPct: 0, total: 0 };
    }
    const dist = feedbackSummary.rating_distribution;
    let posCount = 0;
    let neuCount = 0;
    let critCount = 0;
    for (const b of dist) {
      if (b.rating >= 4) posCount += b.count;
      else if (b.rating === 3) neuCount += b.count;
      else critCount += b.count;
    }
    const total = feedbackSummary.total_responses;
    return {
      positivePct: Math.round((posCount / total) * 100),
      neutralPct: Math.round((neuCount / total) * 100),
      criticalPct: Math.round((critCount / total) * 100),
      total,
    };
  }, [feedbackSummary]);

  // Governance Alerts
  const governanceAlerts = useMemo(() => {
    const alerts: { id: string; type: "critical" | "warning" | "info"; title: string; detail: string }[] = [];

    // Check waste threshold breaches
    if (waste && waste.by_unit.length > 0) {
      const breachedUnits = waste.by_unit.filter((u) => Number(u.waste_percentage) >= 15);
      if (breachedUnits.length > 0) {
        alerts.push({
          id: "waste-breach",
          type: "critical",
          title: "High Food Waste Rate Alert",
          detail: `Waste threshold exceeded (>=15%) in: ${breachedUnits
            .map((u) => `${u.unit.toUpperCase()} (${Number(u.waste_percentage).toFixed(1)}%)`)
            .join(", ")}. Management review of batch sizes recommended.`,
        });
      }
    }

    // Check satisfaction threshold
    if (feedbackSummary && feedbackSummary.average_rating) {
      const avg = Number(feedbackSummary.average_rating);
      if (avg < 3.2) {
        alerts.push({
          id: "satisfaction-dip",
          type: "critical",
          title: "Student Satisfaction Critical",
          detail: `Hostel satisfaction rating is ${avg.toFixed(2)} / 5.0 (below target 3.5). Review lowest-rated dishes and kitchen complaints.`,
        });
      } else if (avg < 3.5) {
        alerts.push({
          id: "satisfaction-watch",
          type: "warning",
          title: "Student Satisfaction Under Watch",
          detail: `Hostel satisfaction rating is ${avg.toFixed(2)} / 5.0, slightly below the 3.5 benchmark.`,
        });
      }
    }

    // Check procurement concentration
    if (procurement && procurement.by_supplier && procurement.by_supplier.length > 0) {
      const totalSpend = Number(procurement.total_cost || 0);
      if (totalSpend > 0) {
        const topSupplier = procurement.by_supplier[0];
        const topSpend = Number(topSupplier.total_cost || 0);
        const ratio = (topSpend / totalSpend) * 100;
        if (ratio >= 65 && procurement.by_supplier.length > 1) {
          alerts.push({
            id: "vendor-concentration",
            type: "warning",
            title: "Vendor Spend Concentration",
            detail: `${topSupplier.supplier} accounts for ${ratio.toFixed(0)}% of total procurement spend (${formatIndianCurrency(topSpend)}). Consider multi-vendor diversification.`,
          });
        }
      }
    }

    return alerts;
  }, [waste, feedbackSummary, procurement]);

  return (
    <div className="space-y-6" data-testid="admin-analytics-view">
      {/* 1. Strategic Hostel KPIs */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Strategic Hostel KPIs">
        {/* Canonical Attendance & Engagement Hero */}
        <div className="flex flex-col justify-between rounded-2xl border border-[#1E2E4A] bg-[#17243A] p-5 shadow-sm text-white">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#8DB7FF]">
              Canonical Attendance &amp; Engagement
            </p>
            <p className="mt-2 font-serif text-3xl font-bold tracking-tight text-white">
              {formatIndianNumber(attendance?.total_unique_attendance ?? 0)}
            </p>
          </div>
          <div className="mt-3 space-y-1 border-t border-white/10 pt-2.5">
            <p className="font-mono text-[11px] text-slate-300">
              Swipe: {formatIndianNumber(attendance?.swipe_attendance ?? 0)} · Manual:{" "}
              {formatIndianNumber(attendance?.manual_attendance ?? 0)}
            </p>
            {attendanceDeltaPct !== null && (
              <p
                className={`font-mono text-[11px] font-semibold ${
                  attendanceDeltaPct >= 0 ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {attendanceDeltaPct >= 0 ? "+" : ""}
                {attendanceDeltaPct}% vs prior period (
                {formatIndianNumber(prevAttendance?.total_unique_attendance ?? 0)})
              </p>
            )}
          </div>
        </div>

        {/* Procurement Expenditure */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Procurement Expenditure
            </p>
            <p className="mt-2 font-serif text-3xl font-bold tracking-tight text-[#17243A]">
              {formatIndianCurrency(procurement?.total_cost)}
            </p>
          </div>
          <div className="mt-3 space-y-0.5 border-t border-slate-100 pt-2.5">
            <p className="text-xs text-slate-600">
              {formatIndianNumber(procurement?.total_records ?? 0)} purchase order(s)
            </p>
            <p className="font-mono text-[11px] text-[#356AE6] font-semibold">
              {(procurement?.by_supplier ?? []).length} supplier(s) ·{" "}
              {(procurement?.by_ingredient ?? []).length} ingredient(s)
            </p>
          </div>
        </div>

        {/* Student Satisfaction Index */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Student Satisfaction Index
            </p>
            <p className="mt-2 font-serif text-3xl font-bold tracking-tight text-[#17243A]">
              {feedbackSummary?.average_rating
                ? `${Number(feedbackSummary.average_rating).toFixed(2)} / 5`
                : "—"}
            </p>
          </div>
          <div className="mt-3 space-y-0.5 border-t border-slate-100 pt-2.5">
            <p className="text-xs text-slate-600">
              {formatIndianNumber(feedbackSummary?.total_responses ?? 0)} ratings ·{" "}
              {formatIndianNumber(feedbackSummary?.unique_students_responded ?? 0)} students
            </p>
            <p className="font-mono text-[11px] text-slate-500">
              {formatIndianNumber(feedbackSummary?.unique_sessions_covered ?? 0)} meal sessions covered
            </p>
          </div>
        </div>

        {/* Aggregate Food Waste (Multi-Unit Snapshot) */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Waste Impact By Unit
            </p>
            {waste && waste.by_unit.length > 0 ? (
              <div className="mt-2.5 space-y-1.5">
                {waste.by_unit.map((u) => {
                  const pct = Number(u.waste_percentage);
                  return (
                    <div
                      key={u.unit}
                      className="flex items-baseline justify-between gap-2 border-b border-slate-100 pb-1 text-xs last:border-0 last:pb-0"
                    >
                      <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#356AE6]">
                        {u.unit}
                      </span>
                      <span className="font-mono text-xs">
                        <span
                          className={
                            pct >= 15
                              ? "font-bold text-rose-600"
                              : pct >= 10
                              ? "font-bold text-amber-600"
                              : "font-bold text-[#17243A]"
                          }
                        >
                          {pct.toFixed(1)}%
                        </span>{" "}
                        <span className="text-slate-500">
                          ({formatIndianNumber(u.leftover_quantity)} {u.unit})
                        </span>
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="mt-2.5 text-xs text-slate-500">No production records in window.</p>
            )}
          </div>
          <p className="mt-3 border-t border-slate-100 pt-2.5 font-mono text-[10px] text-slate-400">
            Units strictly segregated (never combined)
          </p>
        </div>
      </section>

      {/* 2. Governance Alerts (if any) */}
      {governanceAlerts.length > 0 && (
        <section aria-label="Administrative Governance Alerts" className="space-y-2">
          {governanceAlerts.map((alert) => (
            <div
              key={alert.id}
              className={`flex items-start gap-3 rounded-xl border p-4 text-xs shadow-xs ${
                alert.type === "critical"
                  ? "border-rose-200 bg-rose-50 text-rose-900"
                  : "border-amber-200 bg-amber-50 text-amber-900"
              }`}
            >
              <span className="font-mono text-base font-bold">
                {alert.type === "critical" ? "!" : "i"}
              </span>
              <div className="flex-1">
                <p className="font-bold">{alert.title}</p>
                <p className="mt-0.5 opacity-90">{alert.detail}</p>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* 3. Hostel Attendance & Engagement Trends */}
      <section className="grid gap-4 lg:grid-cols-3" aria-label="Hostel Attendance Intelligence">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#356AE6]">
                Institutional Engagement
              </span>
              <h2 className="mt-0.5 text-lg font-bold text-[#17243A]">
                Hostel Attendance Trajectory
              </h2>
            </div>
            <span className="font-mono text-[11px] text-slate-500">
              Canonical check-ins across all student entries
            </span>
          </div>

          {dailyAttendance.length === 0 ? (
            <div className="mt-5 flex flex-col items-center justify-center border border-dashed border-slate-200 bg-slate-50 py-10 text-center rounded-xl">
              <span className="font-mono text-xs uppercase tracking-wider text-slate-400">
                No attendance data
              </span>
              <p className="mt-1 text-sm text-slate-600">
                No verified attendance records between {dateFrom} and {dateTo}.
              </p>
            </div>
          ) : (
            <div className="mt-5">
              <div className="flex">
                {/* Y-axis Ticks */}
                <div className="flex h-48 w-10 shrink-0 select-none flex-col justify-between pb-6 pr-2 text-right font-mono text-[10px] text-slate-400">
                  {yTicks.map((tick) => (
                    <span key={tick}>{formatIndianNumber(tick)}</span>
                  ))}
                </div>

                {/* Bar Plot */}
                <div className="relative min-w-0 flex-1">
                  <div className="pointer-events-none absolute inset-x-0 top-0 bottom-6 flex flex-col justify-between">
                    {yTicks.map((tick, idx) => (
                      <div
                        key={`grid-${tick}-${idx}`}
                        className={`w-full border-b ${
                          idx === yTicks.length - 1
                            ? "border-slate-300"
                            : "border-dashed border-slate-100"
                        }`}
                      />
                    ))}
                  </div>

                  <div
                    className={`relative z-10 flex h-48 items-end gap-2 overflow-x-auto px-1 pb-6 md:gap-3 ${
                      dailyAttendance.length === 1 ? "justify-center" : ""
                    }`}
                  >
                    {dailyAttendance.slice(-21).map((d) => {
                      const heightPct = Math.max(
                        4,
                        Math.min(100, Math.round((d.total / yMax) * 100))
                      );
                      const isHovered = hoveredDate === d.date;
                      return (
                        <div
                          key={d.date}
                          tabIndex={0}
                          role="img"
                          aria-label={`${d.date}: ${d.total} attendees`}
                          title={`${d.date}: ${d.total} attendees (B: ${d.breakfast}, L: ${d.lunch}, D: ${d.dinner})`}
                          onMouseEnter={() => setHoveredDate(d.date)}
                          onMouseLeave={() => setHoveredDate(null)}
                          onFocus={() => setHoveredDate(d.date)}
                          onBlur={() => setHoveredDate(null)}
                          onClick={() => setHoveredDate(d.date)}
                          className={`group relative flex h-full cursor-pointer flex-col items-center justify-end outline-none ${
                            dailyAttendance.length === 1
                              ? "w-28 max-w-[112px]"
                              : "min-w-[34px] flex-1 max-w-[52px]"
                          }`}
                        >
                          <span
                            className={`mb-1 font-mono text-[10px] transition-colors ${
                              isHovered
                                ? "font-bold text-[#356AE6]"
                                : "font-medium text-slate-500"
                            }`}
                          >
                            {d.total}
                          </span>
                          <div className="relative flex w-full flex-1 items-end justify-center">
                            <div
                              className={`w-full max-w-[40px] rounded-t-sm transition-all duration-200 ${
                                isHovered
                                  ? "bg-[#1D4ED8] ring-2 ring-[#356AE6]/30"
                                  : "bg-[#356AE6] hover:bg-[#2B55BA]"
                              }`}
                              style={{ height: `${heightPct}%` }}
                            />
                          </div>
                          <span
                            className={`mt-1.5 whitespace-nowrap font-mono text-[10px] transition-colors ${
                              isHovered
                                ? "font-bold text-[#17243A]"
                                : "text-slate-400"
                            }`}
                          >
                            {formatChartDate(d.date)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Day Breakdown & High/Low Summary */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs">
                {hoveredDay ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5">
                    <span className="font-mono font-medium text-[#356AE6]">
                      {hoveredDay.date} ({formatChartDate(hoveredDay.date)}):
                    </span>
                    <span className="font-mono font-bold text-[#17243A]">
                      {formatIndianNumber(hoveredDay.total)} students
                    </span>
                    <span className="font-mono text-[11px] text-slate-600">
                      (Breakfast: {hoveredDay.breakfast} · Lunch: {hoveredDay.lunch} · Dinner: {hoveredDay.dinner})
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-4 text-slate-600">
                    {highLowDays.highest && (
                      <span>
                        Peak turnout:{" "}
                        <strong className="font-mono text-[#17243A]">
                          {formatChartDate(highLowDays.highest.date)} (
                          {formatIndianNumber(highLowDays.highest.total)})
                        </strong>
                      </span>
                    )}
                    {highLowDays.lowest && (
                      <span>
                        Lowest turnout:{" "}
                        <strong className="font-mono text-[#17243A]">
                          {formatChartDate(highLowDays.lowest.date)} (
                          {formatIndianNumber(highLowDays.lowest.total)})
                        </strong>
                      </span>
                    )}
                  </div>
                )}
                <span className="font-mono text-[10px] text-slate-400">
                  Select bar to view meal details
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Meal-Wise Distribution */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div>
            <div className="border-b border-slate-100 pb-3">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#356AE6]">
                Session Share
              </span>
              <h2 className="mt-0.5 text-lg font-bold text-[#17243A]">
                Hostel Meal Distribution
              </h2>
            </div>
            <div className="mt-5 space-y-4">
              {mealDistribution.map((m) => (
                <div key={m.meal_type}>
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-[#17243A]">
                      {formatMealLabel(m.meal_type)}
                    </span>
                    <span className="font-mono text-slate-500">
                      {formatIndianNumber(m.count)} ({m.percentage}%)
                    </span>
                  </div>
                  <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-2.5 rounded-full transition-all duration-300 ${
                        m.meal_type === "breakfast"
                          ? "bg-[#F0A44B]"
                          : m.meal_type === "lunch"
                          ? "bg-[#356AE6]"
                          : "bg-[#17243A]"
                      }`}
                      style={{
                        width: `${Math.round((m.count / maxMealAtt) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
          <p className="mt-4 border-t border-slate-100 pt-3 font-mono text-[11px] text-slate-500">
            Total check-ins: {formatIndianNumber(attendance?.swipe_attendance ?? 0)} swipe ·{" "}
            {formatIndianNumber(attendance?.manual_attendance ?? 0)} manual
          </p>
        </div>
      </section>

      {/* 4. Procurement Expenditure & Vendor Allocation */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs" aria-label="Procurement Expenditure & Budget Monitoring">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#356AE6]">
              Budget &amp; Vendor Oversight
            </span>
            <h2 className="mt-0.5 text-lg font-bold text-[#17243A]">
              Procurement Expenditure &amp; Cost Allocation
            </h2>
          </div>
          <span className="font-mono text-xs font-semibold text-[#356AE6]">
            Total Spend: {formatIndianCurrency(procurement?.total_cost)} ({formatIndianNumber(procurement?.total_records ?? 0)} purchase orders)
          </span>
        </div>

        {!procurement || procurement.total_records === 0 ? (
          <p className="mt-4 text-sm text-slate-500">
            No procurement purchase records logged between {dateFrom} and {dateTo}.
          </p>
        ) : (
          <div className="mt-4 grid gap-5 lg:grid-cols-3">
            {/* Spend by Date */}
            <div>
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-500">
                Spend by Purchase Date
              </h3>
              <div className="mt-3 space-y-2.5">
                {(() => {
                  const dates = (procurement.by_date ?? []).slice(-7);
                  const maxDateCost = Math.max(1, ...dates.map((d) => Number(d.total_cost ?? 0)));
                  return dates.length === 0 ? (
                    <p className="text-xs text-slate-500">No dated spend entries.</p>
                  ) : (
                    dates.map((d) => {
                      const cost = Number(d.total_cost ?? 0);
                      const pct = Math.max(6, Math.round((cost / maxDateCost) * 100));
                      return (
                        <div key={d.purchase_date}>
                          <div className="flex justify-between text-xs">
                            <span className="font-mono text-[#17243A]">
                              {formatChartDate(d.purchase_date)} ({d.record_count} PO)
                            </span>
                            <span className="font-mono font-semibold text-[#356AE6]">
                              {formatIndianCurrency(d.total_cost)}
                            </span>
                          </div>
                          <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-[#356AE6]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })
                  );
                })()}
              </div>
            </div>

            {/* Spend by Supplier */}
            <div>
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-500">
                Vendor Spend Breakdown
              </h3>
              <div className="mt-3 space-y-2.5">
                {(procurement.by_supplier ?? []).slice(0, 6).map((s) => (
                  <div
                    key={s.supplier}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[#17243A]">{s.supplier}</p>
                      <p className="font-mono text-[10px] text-slate-500">
                        {s.record_count} invoice(s)
                      </p>
                    </div>
                    <span className="shrink-0 font-mono font-semibold text-[#356AE6]">
                      {formatIndianCurrency(s.total_cost)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Top Ingredient Cost Drivers */}
            <div>
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-500">
                Top Ingredient Cost Drivers
              </h3>
              <div className="mt-3 space-y-2.5">
                {(procurement.by_ingredient ?? []).slice(0, 6).map((ing) => (
                  <div
                    key={`${ing.ingredient_name}-${ing.unit}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[#17243A]">
                        {ing.ingredient_name}
                      </p>
                      <p className="font-mono text-[10px] text-slate-500">
                        {formatQuantityWithUnit(ing.total_quantity, ing.unit)} · {ing.record_count} PO(s)
                      </p>
                    </div>
                    <span className="shrink-0 font-mono font-semibold text-[#17243A]">
                      {formatIndianCurrency(ing.total_cost)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 5. Food Waste Macro Trends (Strategic Multi-Unit Overview) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs" aria-label="Food Waste Macro Overview">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#356AE6]">
              Waste Governance
            </span>
            <h2 className="mt-0.5 text-lg font-bold text-[#17243A]">
              Food Waste Macro Trends Across Units
            </h2>
            <p className="text-xs text-slate-500">
              Units are strictly segregated. Estimated consumed = prepared minus leftover (unmixed units).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(["kg", "liters", "portions"] as const).map((unit) => (
              <button
                key={unit}
                type="button"
                onClick={() => setActiveUnit(unit)}
                className={`rounded-lg px-3 py-1 font-mono text-xs uppercase font-semibold transition ${
                  activeUnit === unit
                    ? "bg-[#356AE6] text-white shadow-xs"
                    : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                {unit}
              </button>
            ))}
            {waste && waste.total_records > 0 && (
              <button
                type="button"
                onClick={() => {
                  const csv = buildWasteReportCsv(waste, `${dateFrom} to ${dateTo}`);
                  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `messiq-admin-waste-report-${dateFrom}-to-${dateTo}.csv`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="ml-1 rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-[#17243A] shadow-xs transition hover:bg-slate-50"
              >
                Export CSV
              </button>
            )}
          </div>
        </div>

        {/* Multi-Unit Snapshot Cards */}
        {waste && waste.by_unit.length > 0 ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {waste.by_unit.map((u) => {
              const wastePct = Number(u.waste_percentage);
              const isSelected = activeUnit === u.unit;
              return (
                <div
                  key={u.unit}
                  onClick={() => setActiveUnit(u.unit)}
                  className={`cursor-pointer rounded-xl border p-4 transition ${
                    isSelected
                      ? "border-[#356AE6] bg-blue-50/50 ring-2 ring-[#356AE6]/20"
                      : "border-slate-200 bg-white hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold uppercase tracking-wider text-[#356AE6]">
                      {u.unit}
                    </span>
                    <span
                      className={`font-mono text-[10px] font-semibold ${
                        wastePct >= 15
                          ? "text-rose-700"
                          : wastePct >= 10
                          ? "text-amber-700"
                          : "text-emerald-700"
                      }`}
                    >
                      {wastePct >= 15 ? "CRITICAL" : wastePct >= 10 ? "MONITOR" : "OPTIMAL"}
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-2xl font-bold text-[#17243A]">
                    {wastePct.toFixed(1)}%
                  </p>
                  <div className="mt-2 space-y-0.5 font-mono text-[11px] text-slate-600">
                    <p>Prepared: {formatIndianNumber(u.prepared_quantity)} {u.unit}</p>
                    <p>Est. Consumed: {formatIndianNumber(u.estimated_consumed_quantity)} {u.unit}</p>
                    <p>Leftover: {formatIndianNumber(u.leftover_quantity)} {u.unit}</p>
                  </div>
                  {u.average_waste_per_attendee && (
                    <p className="mt-2 border-t border-slate-100 pt-1.5 font-mono text-[10px] text-slate-400">
                      Avg Waste/Attendee: {u.average_waste_per_attendee} {u.unit}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="mt-4 text-sm text-slate-500">No waste production logged for this window.</p>
        )}

        {/* Selected Unit Drill-down: Top Leftover Dishes & Trend */}
        {(unitDishes ?? []).length > 0 && (
          <div className="mt-5 grid gap-5 border-t border-slate-100 pt-4 lg:grid-cols-2">
            <div>
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-500">
                Highest Waste Dishes in {activeUnit.toUpperCase()}
              </h3>
              <div className="mt-3 space-y-2">
                {[...(unitDishes ?? [])]
                  .sort((a, b) => Number(b.waste_percentage) - Number(a.waste_percentage))
                  .slice(0, 5)
                  .map((d) => (
                    <div key={`${d.menu_item_id}-${d.unit}`} className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs">
                      <div className="flex justify-between font-semibold text-[#17243A]">
                        <span>{d.menu_item_name}</span>
                        <span className={Number(d.waste_percentage) >= 15 ? "text-rose-600 font-bold" : "text-[#356AE6] font-bold"}>
                          {Number(d.waste_percentage).toFixed(1)}% waste
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap justify-between gap-x-2 font-mono text-[11px] text-slate-500">
                        <span>Prep: {formatQuantityWithUnit(d.prepared_quantity, activeUnit)}</span>
                        <span>Est. Consumed: {formatQuantityWithUnit(d.estimated_consumed_quantity, activeUnit)}</span>
                        <span>Left: {formatQuantityWithUnit(d.leftover_quantity, activeUnit)}</span>
                      </div>
                      <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-500">
                        <span>Attendance: {formatIndianNumber(d.attendance_count ?? 0)}</span>
                        <span>
                          Waste/Attendee:{" "}
                          {d.waste_per_attendee !== null && d.waste_per_attendee !== undefined
                            ? `${d.waste_per_attendee} ${activeUnit}`
                            : "—"}
                        </span>
                      </div>
                    </div>
                  ))}
              </div>
            </div>

            <div>
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-500">
                Daily Waste % Trajectory ({activeUnit.toUpperCase()})
              </h3>
              {wasteTrend.length < 2 ? (
                <p className="mt-3 text-xs text-slate-500">
                  Insufficient multi-day data points to display trend line.
                </p>
              ) : (
                <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <svg
                    viewBox="0 0 320 90"
                    className="h-24 w-full"
                    role="img"
                    aria-label={`Daily waste trajectory in ${activeUnit}`}
                  >
                    <polyline
                      fill="none"
                      stroke="#356AE6"
                      strokeWidth="2.5"
                      points={wasteTrend
                        .map((pt, idx) => {
                          const x = (idx / Math.max(1, wasteTrend.length - 1)) * 300 + 10;
                          const maxPct = Math.max(20, ...wasteTrend.map((w) => w.wastePercentage));
                          const y = 80 - (pt.wastePercentage / maxPct) * 65;
                          return `${x},${y}`;
                        })
                        .join(" ")}
                    />
                  </svg>
                  <div className="flex justify-between font-mono text-[10px] text-slate-500">
                    <span>{wasteTrend[0].date}</span>
                    <span className="font-semibold text-[#356AE6]">
                      Latest: {wasteTrend[wasteTrend.length - 1].wastePercentage}%
                    </span>
                    <span>{wasteTrend[wasteTrend.length - 1].date}</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
        {/* Selected Unit Meal-Wise Waste Per Attendee */}
        {(waste?.by_meal ?? []).filter((m) => m.unit === activeUnit).length > 0 && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-500">
              Meal-Wise Waste Per Attendee ({activeUnit.toUpperCase()})
            </h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              {(waste?.by_meal ?? [])
                .filter((m) => m.unit === activeUnit)
                .map((m) => (
                  <div
                    key={`${m.meal_type}-${m.unit}`}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between font-semibold text-[#17243A]">
                      <span>{formatMealLabel(m.meal_type)}</span>
                      <span className="font-mono text-[#356AE6]">
                        {Number(m.waste_percentage).toFixed(1)}% waste
                      </span>
                    </div>
                    <div className="mt-1.5 space-y-0.5 font-mono text-[11px] text-slate-600">
                      <p>Attendance: {formatIndianNumber(m.attendance_count)}</p>
                      <p>Leftover: {formatQuantityWithUnit(m.leftover_quantity, m.unit)}</p>
                      <p className="font-semibold text-[#17243A]">
                        Waste/Attendee:{" "}
                        {m.waste_per_attendee !== null
                          ? `${m.waste_per_attendee} ${m.unit}`
                          : "—"}
                      </p>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}
      </section>

      {/* 6. Student Sentiment & Institution-Wide Dish Performance */}
      <section className="grid gap-4 lg:grid-cols-2" aria-label="Student Satisfaction and Dish Ratings">
        {/* Rating Distribution & Sentiment */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="border-b border-slate-100 pb-3">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#356AE6]">
              Hostel Sentiment
            </span>
            <h2 className="mt-0.5 text-lg font-bold text-[#17243A]">
              Institutional Rating Distribution
            </h2>
          </div>

          {feedbackSummary && feedbackSummary.total_responses > 0 ? (
            <div className="mt-4 space-y-4">
              {/* Sentiment Summary Badges */}
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2">
                  <p className="font-mono text-lg font-bold text-emerald-700">
                    {sentimentStats.positivePct}%
                  </p>
                  <p className="text-[11px] font-semibold text-emerald-800">Positive (4-5★)</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-2">
                  <p className="font-mono text-lg font-bold text-slate-700">
                    {sentimentStats.neutralPct}%
                  </p>
                  <p className="text-[11px] font-semibold text-slate-700">Neutral (3★)</p>
                </div>
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-2">
                  <p className="font-mono text-lg font-bold text-rose-700">
                    {sentimentStats.criticalPct}%
                  </p>
                  <p className="text-[11px] font-semibold text-rose-800">Critical (1-2★)</p>
                </div>
              </div>

              {/* Star-by-Star Breakdown */}
              <div className="space-y-2">
                {(feedbackSummary.rating_distribution ?? []).map((b) => (
                  <div key={b.rating} className="flex items-center gap-2 text-xs">
                    <span className="w-10 font-mono font-medium text-slate-600">{b.rating} ★</span>
                    <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-2.5 rounded-full bg-[#356AE6]"
                        style={{ width: `${Number(b.percentage)}%` }}
                      />
                    </div>
                    <span className="w-20 text-right font-mono text-slate-500">
                      {b.count} ({b.percentage}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="mt-4 text-sm text-slate-500">No ratings logged between {dateFrom} and {dateTo}.</p>
          )}
        </div>

        {/* Highest and Lowest Rated Dishes across Hostel */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="border-b border-slate-100 pb-3">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#356AE6]">
              Menu Performance
            </span>
            <h2 className="mt-0.5 text-lg font-bold text-[#17243A]">
              Highest vs. Lowest Rated Dishes
            </h2>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#356AE6]">
                Top 5 Rated Dishes
              </p>
              <ul className="mt-2 space-y-1.5 text-xs">
                {dishRatingSummary.topRated.slice(0, 5).map((d) => (
                  <li
                    key={`top-${d.menu_item_id}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2"
                  >
                    <span className="truncate font-medium text-[#17243A]">{d.menu_item_name}</span>
                    <span className="shrink-0 font-mono font-bold text-[#356AE6]">
                      {d.average_rating} ★ <span className="font-normal text-slate-500">({d.response_count})</span>
                    </span>
                  </li>
                ))}
                {dishRatingSummary.topRated.length === 0 && (
                  <li className="text-xs text-slate-500">No ratings recorded.</li>
                )}
              </ul>
            </div>

            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-rose-700">
                Bottom 5 Rated Dishes
              </p>
              <ul className="mt-2 space-y-1.5 text-xs">
                {dishRatingSummary.lowestRated.slice(0, 5).map((d) => (
                  <li
                    key={`low-${d.menu_item_id}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50/50 p-2"
                  >
                    <span className="truncate font-medium text-[#17243A]">{d.menu_item_name}</span>
                    <span className="shrink-0 font-mono font-bold text-rose-700">
                      {d.average_rating} ★ <span className="font-normal text-slate-500">({d.response_count})</span>
                    </span>
                  </li>
                ))}
                {dishRatingSummary.lowestRated.length === 0 && (
                  <li className="text-xs text-slate-500">No ratings recorded.</li>
                )}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* 6b. Menu-Wise Attendance & Feedback Summary */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs" aria-label="Menu-Wise Attendance and Feedback Summary">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#356AE6]">
              Menu × Attendance × Feedback
            </span>
            <h2 className="mt-0.5 text-lg font-bold text-[#17243A]">
              Menu-Wise Attendance &amp; Feedback Summary
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {menuAttendanceFeedback?.denominator_note ??
                "Aggregates non-revoked attendance across sessions in which each dish was served."}
            </p>
          </div>
          <span className="font-mono text-[11px] text-slate-500">
            {menuAttendanceFeedback?.items.length ?? 0} dish(es)
          </span>
        </div>

        {!menuAttendanceFeedback || menuAttendanceFeedback.items.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">
            No scheduled menu items found between {dateFrom} and {dateTo}.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 font-semibold text-slate-500 uppercase">
                <tr>
                  <th className="px-3 py-2.5">Menu Item</th>
                  <th className="px-3 py-2.5 text-right">Sessions Served</th>
                  <th className="px-3 py-2.5 text-right">Attendance</th>
                  <th className="px-3 py-2.5 text-right">Feedback Responses</th>
                  <th className="px-3 py-2.5 text-right">Response Rate</th>
                  <th className="px-3 py-2.5 text-right">Average Rating</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {menuAttendanceFeedback.items.map((item) => (
                  <tr key={item.menu_item_id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-[#17243A]">{item.menu_item_name}</p>
                      <p className="font-mono text-[10px] text-slate-500">{item.category}</p>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-[#17243A]">
                      {formatIndianNumber(item.sessions_served)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-[#17243A]">
                      {formatIndianNumber(item.total_attendance)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-[#17243A]">
                      {formatIndianNumber(item.feedback_count)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-slate-600">
                      {Number(item.response_rate_pct).toFixed(1)}%
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold">
                      {item.average_rating !== null ? (
                        <span className="text-[#356AE6]">
                          {Number(item.average_rating).toFixed(1)}/5
                        </span>
                      ) : (
                        <span className="font-normal text-slate-400">No ratings</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 7. Strategic Management Insights */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs" aria-label="Evidence-Backed Operational Insights">
        <div className="border-b border-slate-100 pb-3">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#356AE6]">
            Evidence-Backed Governance
          </span>
          <h2 className="mt-0.5 text-lg font-bold text-[#17243A]">
            Strategic Management Insights
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Systematically derived from canonical attendance, waste records, and feedback between {dateFrom} and {dateTo}.
          </p>
        </div>

        {insights.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">
            All operational indicators are within expected parameters. No anomaly insights triggered.
          </p>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {insights.map((ins) => (
              <div
                key={ins.id}
                className={`rounded-xl border p-4 shadow-xs ${
                  ins.severity === "attention"
                    ? "border-rose-200 bg-rose-50/50"
                    : "border-slate-200 bg-slate-50"
                }`}
              >
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#356AE6]">
                  {ins.category}
                </span>
                <p className="mt-1 text-sm font-bold text-[#17243A]">
                  {ins.title}
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  {ins.evidence}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
