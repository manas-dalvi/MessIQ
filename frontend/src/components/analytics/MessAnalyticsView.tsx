"use client";

import React, { useMemo } from "react";

import {
  type DailyWastePoint,
  type MeasurementUnit,
  formatIndianNumber,
  formatQuantityWithUnit,
} from "@/lib/analytics";
import type {
  AttendanceSummary,
  FeedbackDetailRecord,
  FeedbackSummary,
  MealSessionRecord,
  MenuAttendanceFeedbackSummary,
  RecommendationDetailRecord,
  RecommendationGenerateResult,
  WasteReportSummary,
} from "@/lib/types";

export interface MessAnalyticsViewProps {
  dateFrom: string;
  dateTo: string;
  attendance: AttendanceSummary | null;
  attendanceDeltaPct: number | null;
  unitWaste: WasteReportSummary["by_unit"][number] | null;
  activeUnit: MeasurementUnit;
  setActiveUnit: (unit: MeasurementUnit) => void;
  feedbackSummary: FeedbackSummary | null;
  menuAttendanceFeedback: MenuAttendanceFeedbackSummary | null;
  recommendations: RecommendationDetailRecord[];
  meals: MealSessionRecord[];
  unitMeals: WasteReportSummary["by_meal"];
  unitDishes: WasteReportSummary["by_dish"];
  wasteTrend: DailyWastePoint[];
  productionCoverage: { loaded: number; total: number; isTruncated: boolean };
  feedbackCoverage: { loaded: number; total: number; isTruncated: boolean };
  commentItems: FeedbackDetailRecord[];
  dishRatingSummary: {
    topRated: { menu_item_id: number; menu_item_name: string; average_rating: string; response_count: number }[];
    lowestRated: { menu_item_id: number; menu_item_name: string; average_rating: string; response_count: number }[];
  };
  selectedRecSessionId: number | "";
  setSelectedRecSessionId: React.Dispatch<React.SetStateAction<number | "">>;
  bufferInput: string;
  setBufferInput: React.Dispatch<React.SetStateAction<string>>;
  generatingRec: boolean;
  recResult: RecommendationGenerateResult | null;
  recError: string | null;
  handleGenerateRecommendations: () => Promise<void>;
}

function formatMealLabel(mealType: string): string {
  return mealType.charAt(0).toUpperCase() + mealType.slice(1);
}

export function MessAnalyticsView({
  dateFrom,
  dateTo,
  attendance,
  attendanceDeltaPct,
  unitWaste,
  activeUnit,
  setActiveUnit,
  feedbackSummary,
  menuAttendanceFeedback,
  recommendations,
  meals,
  unitMeals,
  unitDishes,
  wasteTrend,
  productionCoverage,
  feedbackCoverage,
  commentItems,
  dishRatingSummary,
  selectedRecSessionId,
  setSelectedRecSessionId,
  bufferInput,
  setBufferInput,
  generatingRec,
  recResult,
  recError,
  handleGenerateRecommendations,
}: MessAnalyticsViewProps) {
  // Kitchen-specific operational alerts
  const kitchenAlerts = useMemo(() => {
    const alerts: { id: string; type: "warning" | "info"; title: string; detail: string }[] = [];

    // Check if active unit waste exceeds 15%
    if (unitWaste && Number(unitWaste.waste_percentage) >= 15) {
      alerts.push({
        id: "high-leftover",
        type: "warning",
        title: `High Leftover Warning (${activeUnit.toUpperCase()})`,
        detail: `Current waste is ${Number(unitWaste.waste_percentage).toFixed(1)}% (${formatIndianNumber(
          unitWaste.leftover_quantity
        )} ${activeUnit} leftover). Review batch sizes on high-waste dishes below.`,
      });
    }

    // Check lowest rated dish
    if (dishRatingSummary.lowestRated.length > 0) {
      const lowest = dishRatingSummary.lowestRated[0];
      if (Number(lowest.average_rating) < 3.0) {
        alerts.push({
          id: "dish-complaint",
          type: "warning",
          title: `Kitchen Attention: ${lowest.menu_item_name}`,
          detail: `Rated ${lowest.average_rating} ★ across ${lowest.response_count} student review(s). Check seasoning, temperature, and student comments below.`,
        });
      }
    }

    return alerts;
  }, [unitWaste, activeUnit, dishRatingSummary]);

  return (
    <div className="space-y-6" data-testid="mess-analytics-view">
      {/* 1. Kitchen Operations KPIs */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Kitchen Operations KPIs">
        {/* Kitchen Output in Active Unit */}
        <div className="rounded-xl bg-[#FFF8F2] flex flex-col justify-between p-5 text-[#2A0E00] shadow-xs border border-[#383838]">
          <div>
            <div className="flex items-center justify-between gap-2">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#D8873E]">
                Kitchen Output ({activeUnit})
              </p>
              <span className="rounded bg-[#FFF8F2]/10 px-2 py-0.5 font-mono text-[10px] uppercase font-bold text-[#D8873E]">
                {activeUnit}
              </span>
            </div>
            <p className="mt-2 font-bold text-3xl tracking-tight text-[#2A0E00]">
              {unitWaste
                ? formatQuantityWithUnit(unitWaste.prepared_quantity, activeUnit)
                : `0 ${activeUnit}`}
            </p>
          </div>
          <div className="mt-3 space-y-1 border-t border-white/10 pt-2.5">
            <p className="font-mono text-[11px] text-[#735C4E]">
              Consumed:{" "}
              {unitWaste
                ? formatQuantityWithUnit(unitWaste.estimated_consumed_quantity, activeUnit)
                : `0 ${activeUnit}`}{" "}
              · Leftover:{" "}
              {unitWaste
                ? formatQuantityWithUnit(unitWaste.leftover_quantity, activeUnit)
                : `0 ${activeUnit}`}
            </p>
            <p className="font-mono text-[11px] font-semibold text-[#D8873E]">
              Waste: {unitWaste ? `${Number(unitWaste.waste_percentage).toFixed(1)}%` : "0.0%"}
              {unitWaste?.average_waste_per_attendee
                ? ` · ${unitWaste.average_waste_per_attendee} ${activeUnit}/student`
                : ""}
            </p>
          </div>
        </div>

        {/* Meal Session Attendance */}
        <div className="rounded-xl border border-[#F1D8C2] bg-[#FFF8F2] flex flex-col justify-between p-5 shadow-xs">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#735C4E]">
              Meal Session Attendance
            </p>
            <p className="mt-2 font-bold text-3xl tracking-tight text-[#2A0E00]">
              {formatIndianNumber(attendance?.total_unique_attendance ?? 0)}
            </p>
          </div>
          <div className="mt-3 space-y-1 border-t border-[#F1D8C2] pt-2.5">
            <p className="font-mono text-[11px] text-[#735C4E]">
              B: {formatIndianNumber(attendance?.breakfast_attendance ?? 0)} · L:{" "}
              {formatIndianNumber(attendance?.lunch_attendance ?? 0)} · D:{" "}
              {formatIndianNumber(attendance?.dinner_attendance ?? 0)}
            </p>
            {attendanceDeltaPct !== null && (
              <p
                className={`font-mono text-[11px] font-semibold ${attendanceDeltaPct >= 0 ? "text-[#D8873E]" : "text-amber-400"
                  }`}
              >
                {attendanceDeltaPct >= 0 ? "+" : ""}
                {attendanceDeltaPct}% vs prior window
              </p>
            )}
          </div>
        </div>

        {/* Dish Feedback Score */}
        <div className="rounded-xl border border-[#F1D8C2] bg-[#FFF8F2] flex flex-col justify-between p-5 shadow-xs">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#735C4E]">
              Dish Feedback Score
            </p>
            <p className="mt-2 font-bold text-3xl tracking-tight text-[#2A0E00]">
              {feedbackSummary?.average_rating
                ? `${Number(feedbackSummary.average_rating).toFixed(2)} / 5`
                : "—"}
            </p>
          </div>
          <div className="mt-3 space-y-0.5 border-t border-[#F1D8C2] pt-2.5">
            <p className="text-xs text-[#735C4E]">
              {formatIndianNumber(feedbackSummary?.total_responses ?? 0)} dish ratings
            </p>
            <p className="font-mono text-[11px] text-[#735C4E]">
              {(feedbackSummary?.by_dish ?? []).length} dish(es) evaluated
            </p>
          </div>
        </div>

        {/* Prep Recommendations Count */}
        <div className="rounded-xl border border-[#F1D8C2] bg-[#FFF8F2] flex flex-col justify-between p-5 shadow-xs">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#735C4E]">
              Prep Recommendations
            </p>
            <p className="mt-2 font-bold text-3xl tracking-tight text-[#2A0E00]">
              {formatIndianNumber(recommendations.length)}
            </p>
          </div>
          <div className="mt-3 space-y-0.5 border-t border-[#F1D8C2] pt-2.5">
            <p className="text-xs text-[#735C4E]">
              Persisted dish forecasts in window
            </p>
            <p className="font-mono text-[11px] font-semibold text-[#D8873E]">
              {meals.length} session(s) available to plan
            </p>
          </div>
        </div>
      </section>

      {/* 2. Kitchen Operational Alerts */}
      {kitchenAlerts.length > 0 && (
        <section aria-label="Kitchen Operational Alerts" className="space-y-2">
          {kitchenAlerts.map((alert) => (
            <div
              key={alert.id}
              className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/100/10 p-4 text-xs text-rose-300"
            >
              <span className="font-mono text-base font-bold text-amber-400">!</span>
              <div className="flex-1">
                <p className="font-bold text-[#2A0E00]">{alert.title}</p>
                <p className="mt-0.5 opacity-90">{alert.detail}</p>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* 3. Meal-Wise Production & Kitchen Waste Performance */}
      <section className="rounded-xl border border-[#F1D8C2] bg-[#FFF8F2] p-5 shadow-xs" aria-label="Meal-Wise Kitchen Performance">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F1D8C2] pb-3">
          <div>
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#D8873E]">
              Kitchen Execution
            </span>
            <h2 className="mt-0.5 font-bold text-lg text-[#2A0E00]">
              Meal-Wise Production &amp; Leftovers ({activeUnit})
            </h2>
            <p className="text-xs text-[#735C4E]">
              Units are strictly separated. Estimated consumption = prepared minus leftover.
            </p>
          </div>
          <div className="flex gap-1.5">
            {(["kg", "liters", "portions"] as const).map((unit) => (
              <button
                key={unit}
                type="button"
                onClick={() => setActiveUnit(unit)}
                className={`rounded-lg px-3 py-1 font-mono text-xs uppercase font-medium transition-colors ${activeUnit === unit
                  ? "bg-[#D8873E] text-[#2A0E00] shadow-xs font-semibold"
                  : "border border-[#F1D8C2] bg-[#FFF8F2] text-[#735C4E] hover:bg-[#FFF0E2]"
                  }`}
              >
                {unit}
              </button>
            ))}
          </div>
        </div>

        {(unitMeals ?? []).length === 0 && wasteTrend.length === 0 ? (
          <p className="mt-4 text-sm text-[#735C4E]">
            No production records in `{activeUnit}` logged between {dateFrom} and {dateTo}.
          </p>
        ) : (
          <div className="mt-4 grid gap-6 lg:grid-cols-2">
            {/* Meal-Wise Production Table & Visual Bars */}
            <div>
              <h3 className="font-mono text-xs uppercase tracking-wider text-[#735C4E] font-semibold">
                Service Production Breakdown ({activeUnit})
              </h3>
              <div className="mt-3 space-y-3">
                {(unitMeals ?? []).map((m) => {
                  const prep = Math.max(0.01, Number(m.prepared_quantity));
                  const leftPct = Math.min(
                    100,
                    Math.round((Number(m.leftover_quantity) / prep) * 100)
                  );
                  const consumedPct = Math.max(0, 100 - leftPct);
                  return (
                    <div key={`${m.meal_type}-${m.unit}`} className="rounded-xl border border-[#F1D8C2] bg-[#FFFFFF] p-3.5">
                      <div className="flex justify-between text-xs font-semibold text-[#2A0E00]">
                        <span>{formatMealLabel(m.meal_type)}</span>
                        <span className="font-mono text-[#D8873E]">
                          {formatIndianNumber(m.prepared_quantity)} {m.unit} prepared
                        </span>
                      </div>
                      <div className="mt-2 flex h-2.5 w-full overflow-hidden rounded-full bg-[#E5E5E5]">
                        <div
                          className="h-2.5 bg-[#D8873E]"
                          style={{ width: `${consumedPct}%` }}
                          title={`Consumed: ${m.estimated_consumed_quantity} ${m.unit}`}
                        />
                        <div
                          className="h-2.5 bg-[#64748B]"
                          style={{ width: `${leftPct}%` }}
                          title={`Leftover: ${m.leftover_quantity} ${m.unit}`}
                        />
                      </div>
                      <div className="mt-1.5 flex justify-between font-mono text-[10px] text-[#735C4E]">
                        <span className="text-[#D8873E] font-medium">
                          Est. Consumed: {formatIndianNumber(m.estimated_consumed_quantity)} {m.unit} ({consumedPct}%)
                        </span>
                        <span className={Number(m.waste_percentage) >= 15 ? "font-semibold text-amber-400" : ""}>
                          Leftover: {formatIndianNumber(m.leftover_quantity)} {m.unit} ({Number(m.waste_percentage).toFixed(1)}%)
                        </span>
                      </div>
                      <div className="mt-1 flex justify-between font-mono text-[10px] text-[#735C4E]">
                        <span>Attendance: {formatIndianNumber(m.attendance_count)}</span>
                        <span>
                          Waste/Attendee:{" "}
                          {m.waste_per_attendee !== null
                            ? `${m.waste_per_attendee} ${m.unit}`
                            : "—"}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Daily Waste % Trend Line */}
            <div>
              <div className="flex items-baseline justify-between">
                <h3 className="font-mono text-xs uppercase tracking-wider text-[#735C4E] font-semibold">
                  Daily Kitchen Waste % Trend ({activeUnit})
                </h3>
                <span className="font-mono text-[10px] text-[#735C4E]">
                  {productionCoverage.isTruncated
                    ? `Sampled: ${productionCoverage.loaded} of ${productionCoverage.total}`
                    : `Complete: ${productionCoverage.total} records`}
                </span>
              </div>
              {wasteTrend.length < 2 ? (
                <p className="mt-3 text-xs text-[#735C4E]">
                  {wasteTrend.length === 1
                    ? `${wasteTrend[0].date}: ${wasteTrend[0].wastePercentage}% waste (${wasteTrend[0].leftover} / ${wasteTrend[0].prepared} ${activeUnit})`
                    : "Insufficient data points to render trend line."}
                </p>
              ) : (
                <div className="mt-3 rounded-xl border border-[#F1D8C2] bg-[#FFFFFF] p-3">
                  <svg
                    viewBox="0 0 320 90"
                    className="h-24 w-full"
                    role="img"
                    aria-label={`Daily waste percentage in ${activeUnit}`}
                  >
                    <defs>
                      <linearGradient id="wasteAreaFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#FFE2C2" stopOpacity="0.9" />
                        <stop offset="100%" stopColor="#FFF8F2" stopOpacity="0.1" />
                      </linearGradient>
                    </defs>
                    {(() => {
                      const maxPct = Math.max(20, ...wasteTrend.map((w) => w.wastePercentage));
                      const thresholdY = 80 - (15 / maxPct) * 65;
                      const pts = wasteTrend.map((pt, idx) => {
                        const x = (idx / Math.max(1, wasteTrend.length - 1)) * 300 + 10;
                        const y = 80 - (pt.wastePercentage / maxPct) * 65;
                        return { x, y };
                      });
                      const linePoints = pts.map((p) => `${p.x},${p.y}`).join(" ");
                      const areaPoints = `10,80 ${linePoints} 310,80`;
                      return (
                        <>
                          <line
                            x1="10"
                            y1={thresholdY}
                            x2="310"
                            y2={thresholdY}
                            stroke="#A63A00"
                            strokeOpacity="0.35"
                            strokeDasharray="4 4"
                            strokeWidth="1"
                          />
                          <polygon points={areaPoints} fill="url(#wasteAreaFill)" />
                          <polyline
                            fill="none"
                            stroke="#FF6A00"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={linePoints}
                          />
                          {pts.map((p, idx) => (
                            <circle key={idx} cx={p.x} cy={p.y} r="2.5" fill="#A63A00" />
                          ))}
                        </>
                      );
                    })()}
                  </svg>
                  <div className="flex justify-between font-mono text-[10px] text-[#735C4E]">
                    <span>{wasteTrend[0].date}</span>
                    <span className="font-semibold text-[#D8873E]">
                      Latest: {wasteTrend[wasteTrend.length - 1].wastePercentage}%
                    </span>
                    <span>{wasteTrend[wasteTrend.length - 1].date}</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* 4. Dish-Wise Production & Waste Ranking (Portion Tuning for Cooks) */}
      <section className="rounded-xl border border-[#F1D8C2] bg-[#FFF8F2] p-5 shadow-xs" aria-label="Dish Waste Ranking and Portion Tuning">
        <div className="border-b border-[#F1D8C2] pb-3">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#D8873E]">
            Portion &amp; Batch Tuning
          </span>
          <h2 className="mt-0.5 font-bold text-lg text-[#2A0E00]">
            Dish-Wise Waste Ranking ({activeUnit})
          </h2>
          <p className="text-xs text-[#735C4E]">
            Dishes with high leftover percentages require batch size reduction for future meal sessions.
          </p>
        </div>

        {(unitDishes ?? []).length === 0 ? (
          <p className="mt-4 text-sm text-[#735C4E]">
            No dishes recorded in `{activeUnit}` for this period.
          </p>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[...(unitDishes ?? [])]
              .sort((a, b) => Number(b.waste_percentage) - Number(a.waste_percentage))
              .map((d) => {
                const wastePct = Number(d.waste_percentage);
                const prep = Math.max(0.01, Number(d.prepared_quantity));
                const leftPct = Math.min(
                  100,
                  Math.round((Number(d.leftover_quantity) / prep) * 100)
                );
                return (
                  <div
                    key={`${d.menu_item_id}-${d.unit}`}
                    className={`rounded-xl border p-3.5 ${wastePct >= 15
                      ? "border-[#FDE68A] bg-amber-500/100/10"
                      : "border-[#F1D8C2] bg-[#FFFFFF]"
                      }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-bold text-sm text-[#2A0E00]">
                        {d.menu_item_name}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${wastePct >= 15
                          ? "bg-amber-600 text-[#2A0E00]"
                          : "border border-[#FFB36B] bg-[#FFE2C2] text-[#A63A00]"
                          }`}
                      >
                        {wastePct.toFixed(1)}% waste
                      </span>
                    </div>

                    <div className="mt-2.5 flex h-2 w-full overflow-hidden rounded-full bg-[#E5E5E5]">
                      <div
                        className="h-2 bg-[#D8873E]"
                        style={{ width: `${100 - leftPct}%` }}
                      />
                      <div
                        className="h-2 bg-[#64748B]"
                        style={{ width: `${leftPct}%` }}
                      />
                    </div>

                    <div className="mt-2 flex flex-wrap justify-between gap-x-2 font-mono text-[11px] text-[#735C4E]">
                      <span>Prep: {formatQuantityWithUnit(d.prepared_quantity, activeUnit)}</span>
                      <span>Est. Consumed: {formatQuantityWithUnit(d.estimated_consumed_quantity, activeUnit)}</span>
                      <span>Left: {formatQuantityWithUnit(d.leftover_quantity, activeUnit)}</span>
                    </div>
                    <div className="mt-1 flex justify-between font-mono text-[10px] text-[#735C4E]">
                      <span>Attendance: {formatIndianNumber(d.attendance_count ?? 0)}</span>
                      <span>
                        Waste/Attendee:{" "}
                        {d.waste_per_attendee !== null && d.waste_per_attendee !== undefined
                          ? `${d.waste_per_attendee} ${activeUnit}`
                          : "—"}
                      </span>
                    </div>

                    {wastePct >= 15 && (
                      <p className="mt-2 border-t border-[#F59E0B]/20 pt-1.5 text-[10px] font-medium text-amber-400">
                        Action: Reduce preparation batch size by approx. {formatQuantityWithUnit(d.leftover_quantity, activeUnit)}.
                      </p>
                    )}
                  </div>
                );
              })}
          </div>
        )}
      </section>

      {/* 5. Kitchen Service Pacing & Session Attendance */}
      <section className="rounded-xl border border-[#F1D8C2] bg-[#FFF8F2] p-5 shadow-xs" aria-label="Kitchen Service Pacing">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#F1D8C2] pb-3">
          <div>
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#D8873E]">
              Service Pacing
            </span>
            <h2 className="mt-0.5 font-bold text-lg text-[#2A0E00]">
              Recent Meal Session Attendance
            </h2>
          </div>
          <span className="font-mono text-[11px] text-[#735C4E]">
            Detailed check-in channels for kitchen cooking synchronization
          </span>
        </div>

        {!attendance || attendance.sessions.length === 0 ? (
          <p className="mt-4 text-sm text-[#735C4E]">
            No meal session attendance recorded between {dateFrom} and {dateTo}.
          </p>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {attendance.sessions.slice(-9).reverse().map((s) => (
              <div key={s.session_id} className="rounded-xl border border-[#F1D8C2] bg-[#FFFFFF] p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-[#2A0E00]">
                    {formatMealLabel(s.meal_type)}
                  </span>
                  <span className="font-mono text-[11px] text-[#735C4E]">
                    {s.session_date}
                  </span>
                </div>
                <p className="mt-2 font-mono text-2xl font-bold text-[#2A0E00]">
                  {formatIndianNumber(s.total_attendance)}
                </p>
                <div className="mt-1 space-y-0.5 border-t border-[#F1D8C2] pt-1.5 font-mono text-[10px] text-[#735C4E]">
                  <p>Swipe: {s.swipe_attendance} · Manual: {s.manual_attendance}</p>
                  {s.adjusted_attendance > 0 && <p>Adjusted: {s.adjusted_attendance}</p>}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 6. Kitchen Feedback Intelligence & Actual Student Comments */}
      <section className="grid gap-4 lg:grid-cols-2" aria-label="Kitchen Feedback and Student Comments">
        {/* Dish Ratings Summary */}
        <div className="rounded-xl border border-[#F1D8C2] bg-[#FFF8F2] p-5 shadow-xs">
          <div className="border-b border-[#F1D8C2] pb-3">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#D8873E]">
              Recipe Feedback
            </span>
            <h2 className="mt-0.5 font-bold text-lg text-[#2A0E00]">
              Dish Ratings &amp; Criticisms
            </h2>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#D8873E]">
                Highest-Rated Dishes
              </p>
              <ul className="mt-2 space-y-1.5 text-xs">
                {dishRatingSummary.topRated.slice(0, 5).map((d) => (
                  <li key={`top-${d.menu_item_id}`} className="flex justify-between rounded-lg border border-[#F1D8C2] bg-[#FFFFFF] p-2.5">
                    <span className="truncate font-medium text-[#2A0E00]">{d.menu_item_name}</span>
                    <span className="font-mono font-bold text-[#D8873E]">
                      {d.average_rating} ★
                    </span>
                  </li>
                ))}
                {dishRatingSummary.topRated.length === 0 && (
                  <li className="text-xs text-[#735C4E]">No ratings recorded.</li>
                )}
              </ul>
            </div>

            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-400">
                Needs Attention
              </p>
              <ul className="mt-2 space-y-1.5 text-xs">
                {dishRatingSummary.lowestRated.slice(0, 5).map((d) => (
                  <li key={`low-${d.menu_item_id}`} className="flex justify-between rounded-lg border border-amber-500/30 bg-amber-500/100/10 p-2.5">
                    <span className="truncate font-medium text-[#2A0E00]">{d.menu_item_name}</span>
                    <span className="font-mono font-bold text-amber-400">
                      {d.average_rating} ★
                    </span>
                  </li>
                ))}
                {dishRatingSummary.lowestRated.length === 0 && (
                  <li className="text-xs text-[#735C4E]">No ratings recorded.</li>
                )}
              </ul>
            </div>
          </div>
        </div>

        {/* Student Feedback Comments for Kitchen */}
        <div className="rounded-xl border border-[#F1D8C2] bg-[#FFF8F2] p-5 shadow-xs">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#F1D8C2] pb-3">
            <div>
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#D8873E]">
                Student Voice
              </span>
              <h2 className="mt-0.5 font-bold text-lg text-[#2A0E00]">
                Kitchen-Specific Comments
              </h2>
            </div>
            <span className="font-mono text-[10px] text-[#735C4E]">
              {feedbackCoverage.isTruncated
                ? `Sampled: ${feedbackCoverage.loaded} of ${feedbackCoverage.total}`
                : `Complete: ${feedbackCoverage.total} records`}
            </span>
          </div>

          {commentItems.length === 0 ? (
            <p className="mt-4 text-sm text-[#735C4E]">
              No written student comments logged between {dateFrom} and {dateTo}.
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {commentItems.map((c) => (
                <li
                  key={c.id}
                  className="rounded-xl border border-[#F1D8C2] bg-[#FFFFFF] p-3 text-xs"
                >
                  <div className="flex justify-between font-mono text-[11px] text-[#735C4E]">
                    <span className="font-semibold text-[#2A0E00]">
                      {c.menu_item.name} · {c.rating} ★
                    </span>
                    <span>
                      {c.session.session_date} ({formatMealLabel(c.session.meal_type)})
                    </span>
                  </div>
                  <p className="mt-1 text-[#2A0E00]">{c.comment}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* 6b. Menu-Wise Attendance & Feedback Summary */}
      <section className="rounded-xl border border-[#F1D8C2] bg-[#FFF8F2] p-5 shadow-xs" aria-label="Menu-Wise Attendance and Feedback Summary">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#F1D8C2] pb-3">
          <div>
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#D8873E]">
              Menu × Attendance × Feedback
            </span>
            <h2 className="mt-0.5 font-bold text-lg text-[#2A0E00]">
              Menu-Wise Attendance &amp; Feedback Summary
            </h2>
            <p className="mt-0.5 text-xs text-[#735C4E]">
              {menuAttendanceFeedback?.denominator_note ??
                "Aggregates non-revoked attendance across sessions in which each dish was served."}
            </p>
          </div>
          <span className="font-mono text-[11px] text-[#735C4E]">
            {menuAttendanceFeedback?.items.length ?? 0} dish(es)
          </span>
        </div>

        {!menuAttendanceFeedback || menuAttendanceFeedback.items.length === 0 ? (
          <p className="mt-4 text-sm text-[#735C4E]">
            No scheduled menu items found between {dateFrom} and {dateTo}.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full divide-y divide-[#F1D8C2] text-left text-xs">
              <thead className="bg-[#FFFFFF] font-semibold text-[#735C4E] uppercase">
                <tr>
                  <th className="px-3 py-2.5">Menu Item</th>
                  <th className="px-3 py-2.5 text-right">Sessions Served</th>
                  <th className="px-3 py-2.5 text-right">Attendance</th>
                  <th className="px-3 py-2.5 text-right">Feedback Responses</th>
                  <th className="px-3 py-2.5 text-right">Response Rate</th>
                  <th className="px-3 py-2.5 text-right">Average Rating</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1D8C2]">
                {menuAttendanceFeedback.items.map((item) => (
                  <tr key={item.menu_item_id} className="hover:bg-[#FFF0E2]">
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-[#2A0E00]">{item.menu_item_name}</p>
                      <p className="font-mono text-[10px] text-[#735C4E]">{item.category}</p>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-[#2A0E00]">
                      {formatIndianNumber(item.sessions_served)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-[#2A0E00]">
                      {formatIndianNumber(item.total_attendance)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-[#2A0E00]">
                      {formatIndianNumber(item.feedback_count)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-[#735C4E]">
                      {Number(item.response_rate_pct).toFixed(1)}%
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold">
                      {item.average_rating !== null ? (
                        <span className="text-[#D8873E]">
                          {Number(item.average_rating).toFixed(1)}/5
                        </span>
                      ) : (
                        <span className="font-normal text-[#735C4E]">No ratings</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 7. Actionable Smart Preparation Recommendations & Interactive Generator */}
      <section className="rounded-xl border border-[#F1D8C2] bg-[#FFF8F2] p-5 shadow-xs" aria-label="Smart Preparation Recommendations">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#F1D8C2] pb-3">
          <div>
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#D8873E]">
              Batch Sizing Advisory
            </span>
            <h2 className="mt-0.5 font-bold text-lg text-[#2A0E00]">
              Smart Preparation Recommendations
            </h2>
            <p className="text-xs text-[#735C4E]">
              Calculates batch targets from historical consumption. Adjust buffer percentage to prevent stockouts.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Select meal session for recommendations"
              value={selectedRecSessionId}
              onChange={(e) =>
                setSelectedRecSessionId(
                  e.target.value ? Number(e.target.value) : ""
                )
              }
              className="rounded-lg border border-[#F1D8C2] bg-[#FFFFFF] px-3 py-1.5 font-mono text-xs text-[#2A0E00] focus:border-[#D8873E] focus:ring-1 focus:ring-[#D8873E]/20 focus:bg-[#2A0E00] focus:outline-none"
            >
              {meals.length === 0 && <option value="">No sessions scheduled</option>}
              {meals.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.session_date} — {formatMealLabel(m.meal_type)}
                </option>
              ))}
            </select>
            <input
              aria-label="Buffer percentage"
              type="number"
              min={0}
              max={100}
              step="1"
              value={bufferInput}
              onChange={(e) => setBufferInput(e.target.value)}
              className="w-16 rounded-lg border border-[#F1D8C2] bg-[#FFFFFF] px-2.5 py-1.5 font-mono text-xs text-[#2A0E00] focus:border-[#D8873E] focus:ring-1 focus:ring-[#D8873E]/20 focus:bg-[#2A0E00] focus:outline-none"
            />
            <span className="text-xs font-mono text-[#735C4E]">% buffer</span>
            <button
              type="button"
              disabled={!selectedRecSessionId || generatingRec}
              onClick={() => void handleGenerateRecommendations()}
              className="rounded-lg bg-[#D8873E] px-4 py-1.5 text-xs font-semibold text-[#2A0E00] shadow-xs hover:bg-[#C27430] disabled:opacity-60 transition-colors"
            >
              {generatingRec ? "Generating..." : "Generate Advisory"}
            </button>
          </div>
        </div>

        {recError && (
          <p
            role="alert"
            className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/100/10 px-3 py-2 text-xs text-amber-400"
          >
            {recError}
          </p>
        )}

        {recResult && (
          <div className="mt-3 rounded-xl border border-[#FFB36B] bg-[#FFE2C2]/60 p-3 text-xs text-[#5A1F00]">
            Generated targets for {recResult.session_date} ({recResult.meal_type}):{" "}
            {recResult.generated_count} created, {recResult.updated_count} updated,{" "}
            {recResult.insufficient_history_count} with insufficient history.
          </div>
        )}

        {recommendations.length === 0 ? (
          <p className="mt-4 text-sm text-[#735C4E]">
            No persisted recommendations in this window. Select an upcoming meal session above and click Generate Advisory.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm divide-y divide-[#F1D8C2]">
              <thead className="bg-[#FFFFFF] text-xs font-semibold text-[#735C4E] uppercase">
                <tr>
                  <th className="px-3 py-2.5">Meal Session</th>
                  <th className="px-3 py-2.5">Dish</th>
                  <th className="px-3 py-2.5">Suggested Quantity</th>
                  <th className="px-3 py-2.5">Buffer</th>
                  <th className="px-3 py-2.5">Historical Basis</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1D8C2]">
                {recommendations.slice(0, 15).map((r) => (
                  <tr key={r.id} className="hover:bg-[#FFF0E2] transition-colors">
                    <td className="px-3 py-2.5 font-mono text-xs text-[#735C4E]">
                      {r.session_date} ({formatMealLabel(r.meal_type)})
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-[#2A0E00]">{r.menu_item_name}</td>
                    <td className="px-3 py-2.5 font-mono text-xs font-semibold text-[#D8873E]">
                      {r.recommended_quantity
                        ? `${r.recommended_quantity} ${r.unit}`
                        : "Insufficient history"}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs text-[#735C4E]">
                      {r.buffer_percentage}%
                    </td>
                    <td className="px-3 py-2.5 text-xs text-[#735C4E]">
                      {r.historical_basis}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
