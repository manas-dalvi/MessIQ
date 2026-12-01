"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import {
  type DatePreset,
  type MeasurementUnit,
  buildDailyAttendanceSeries,
  buildMealDistribution,
  buildOperationalInsights,
  buildWasteTrendByUnit,
  fetchAllPages,
  findHighLowAttendanceDays,
  getKolkataDateRange,
  getPreviousPeriodRange,
  summarizeDishRatings,
} from "@/lib/analytics";
import type {
  AttendanceSummary,
  FeedbackDetailRecord,
  FeedbackSummary,
  FoodProductionRecord,
  MealSessionRecord,
  MenuAttendanceFeedbackSummary,
  PaginatedResponse,
  ProcurementSummary,
  RecommendationDetailRecord,
  RecommendationGenerateResult,
  WasteReportSummary,
} from "@/lib/types";

import { AdminAnalyticsView } from "./AdminAnalyticsView";
import { MessAnalyticsView } from "./MessAnalyticsView";

export interface AnalyticsClientAdapter {
  getAttendanceSummary: (params?: {
    date_from?: string;
    date_to?: string;
  }) => Promise<AttendanceSummary>;
  getWasteReport: (params?: {
    date_from?: string;
    date_to?: string;
  }) => Promise<WasteReportSummary>;
  listProduction: (params: {
    date_from?: string;
    date_to?: string;
    page?: number;
    page_size?: number;
  }) => Promise<PaginatedResponse<FoodProductionRecord>>;
  getFeedbackSummary: (params?: {
    date_from?: string;
    date_to?: string;
  }) => Promise<FeedbackSummary>;
  getMenuAttendanceFeedbackSummary: (params?: {
    date_from?: string;
    date_to?: string;
  }) => Promise<MenuAttendanceFeedbackSummary>;
  listFeedback: (params: {
    date_from?: string;
    date_to?: string;
    page?: number;
    page_size?: number;
  }) => Promise<PaginatedResponse<FeedbackDetailRecord>>;
  getProcurementSummary: (params?: {
    date_from?: string;
    date_to?: string;
  }) => Promise<ProcurementSummary>;
  listMeals: (params: {
    date_from?: string;
    date_to?: string;
    page?: number;
    page_size?: number;
  }) => Promise<PaginatedResponse<MealSessionRecord>>;
  listRecommendations: (params: {
    date_from?: string;
    date_to?: string;
    page?: number;
    page_size?: number;
  }) => Promise<PaginatedResponse<RecommendationDetailRecord>>;
  generateRecommendations: (
    sessionId: number,
    bufferPercentage: number
  ) => Promise<RecommendationGenerateResult>;
}

export function AnalyticsDashboard({
  client,
  mode = "admin",
}: {
  client: AnalyticsClientAdapter;
  mode?: "admin" | "mess";
}) {
  const isAdmin = mode === "admin";
  const initialRange = useMemo(() => getKolkataDateRange("7d"), []);
  const [preset, setPreset] = useState<DatePreset>("7d");
  const [dateFrom, setDateFrom] = useState(initialRange.dateFrom);
  const [dateTo, setDateTo] = useState(initialRange.dateTo);
  const [customFrom, setCustomFrom] = useState(initialRange.dateFrom);
  const [customTo, setCustomTo] = useState(initialRange.dateTo);

  const [loading, setLoading] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const [attendance, setAttendance] = useState<AttendanceSummary | null>(null);
  const [prevAttendance, setPrevAttendance] =
    useState<AttendanceSummary | null>(null);
  const [waste, setWaste] = useState<WasteReportSummary | null>(null);
  const [productionRows, setProductionRows] = useState<FoodProductionRecord[]>(
    []
  );
  const [productionCoverage, setProductionCoverage] = useState<{
    loaded: number;
    total: number;
    isTruncated: boolean;
  }>({ loaded: 0, total: 0, isTruncated: false });
  const [feedbackSummary, setFeedbackSummary] =
    useState<FeedbackSummary | null>(null);
  const [menuAttendanceFeedback, setMenuAttendanceFeedback] =
    useState<MenuAttendanceFeedbackSummary | null>(null);
  const [feedbackItems, setFeedbackItems] = useState<FeedbackDetailRecord[]>(
    []
  );
  const [feedbackCoverage, setFeedbackCoverage] = useState<{
    loaded: number;
    total: number;
    isTruncated: boolean;
  }>({ loaded: 0, total: 0, isTruncated: false });
  const [procurement, setProcurement] = useState<ProcurementSummary | null>(
    null
  );
  const [meals, setMeals] = useState<MealSessionRecord[]>([]);
  const [recommendations, setRecommendations] = useState<
    RecommendationDetailRecord[]
  >([]);

  const [activeUnit, setActiveUnit] = useState<MeasurementUnit>("kg");
  const [selectedRecSessionId, setSelectedRecSessionId] = useState<
    number | ""
  >("");
  const [bufferInput, setBufferInput] = useState("10");
  const [generatingRec, setGeneratingRec] = useState(false);
  const [recResult, setRecResult] =
    useState<RecommendationGenerateResult | null>(null);
  const [recError, setRecError] = useState<string | null>(null);

  const triggerReload = useCallback(() => {
    setLoading(true);
    setError(null);
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let active = true;
    const prevRange = getPreviousPeriodRange(dateFrom, dateTo);
    Promise.all([
      client.getAttendanceSummary({ date_from: dateFrom, date_to: dateTo }),
      client.getAttendanceSummary({
        date_from: prevRange.dateFrom,
        date_to: prevRange.dateTo,
      }),
      client.getWasteReport({ date_from: dateFrom, date_to: dateTo }),
      fetchAllPages(
        (page, pageSize) =>
          client.listProduction({
            date_from: dateFrom,
            date_to: dateTo,
            page,
            page_size: pageSize,
          }),
        { pageSize: 100, maxPages: 20 }
      ),
      client.getFeedbackSummary({ date_from: dateFrom, date_to: dateTo }),
      client.getMenuAttendanceFeedbackSummary({
        date_from: dateFrom,
        date_to: dateTo,
      }),
      fetchAllPages(
        (page, pageSize) =>
          client.listFeedback({
            date_from: dateFrom,
            date_to: dateTo,
            page,
            page_size: pageSize,
          }),
        { pageSize: 100, maxPages: 15 }
      ),
      client.getProcurementSummary({ date_from: dateFrom, date_to: dateTo }),
      client.listMeals({
        date_from: dateFrom,
        date_to: dateTo,
        page: 1,
        page_size: 100,
      }),
      client.listRecommendations({
        date_from: dateFrom,
        date_to: dateTo,
        page: 1,
        page_size: 100,
      }),
    ])
      .then(
        ([
          attRes,
          prevAttRes,
          wasteRes,
          prodRes,
          fbSumRes,
          menuFbRes,
          fbListRes,
          procRes,
          mealsRes,
          recRes,
        ]) => {
          if (!active) return;
          setAttendance(attRes);
          setPrevAttendance(prevAttRes);
          setWaste(wasteRes);
          setProductionRows(prodRes.items);
          setProductionCoverage({
            loaded: prodRes.items.length,
            total: prodRes.total,
            isTruncated: prodRes.isTruncated,
          });
          setFeedbackSummary(fbSumRes);
          setMenuAttendanceFeedback(menuFbRes);
          setFeedbackItems(fbListRes.items);
          setFeedbackCoverage({
            loaded: fbListRes.items.length,
            total: fbListRes.total,
            isTruncated: fbListRes.isTruncated,
          });
          setProcurement(procRes);
          setMeals(mealsRes.items);
          setRecommendations(recRes.items);
          setError(null);
          if (mealsRes.items.length > 0) {
            setSelectedRecSessionId((prev) =>
              prev && mealsRes.items.some((m) => m.id === prev)
                ? prev
                : mealsRes.items[0].id
            );
          } else {
            setSelectedRecSessionId("");
          }
          if (wasteRes.by_unit.length > 0) {
            setActiveUnit((prev) =>
              wasteRes.by_unit.some((u) => u.unit === prev)
                ? prev
                : wasteRes.by_unit[0].unit
            );
          }
        }
      )
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Failed to load analytics data from server."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [client, dateFrom, dateTo, refreshTick]);

  function applyPreset(next: Exclude<DatePreset, "custom">) {
    const range = getKolkataDateRange(next);
    setPreset(next);
    setLoading(true);
    setError(null);
    setDateFrom(range.dateFrom);
    setDateTo(range.dateTo);
    setCustomFrom(range.dateFrom);
    setCustomTo(range.dateTo);
  }

  function applyCustomRange() {
    if (!customFrom || !customTo || customFrom > customTo) {
      setError("Custom start date must be on or before the end date.");
      return;
    }
    setPreset("custom");
    setLoading(true);
    setError(null);
    setDateFrom(customFrom);
    setDateTo(customTo);
  }

  async function handleGenerateRecommendations() {
    if (!selectedRecSessionId || generatingRec) return;
    const bufferNum = Number(bufferInput);
    if (!Number.isFinite(bufferNum) || bufferNum < 0 || bufferNum > 100) {
      setRecError("Buffer percentage must be between 0 and 100.");
      return;
    }
    setGeneratingRec(true);
    setRecError(null);
    setRecResult(null);
    try {
      const result = await client.generateRecommendations(
        Number(selectedRecSessionId),
        bufferNum
      );
      setRecResult(result);
      const refreshed = await client.listRecommendations({
        date_from: dateFrom,
        date_to: dateTo,
        page: 1,
        page_size: 30,
      });
      setRecommendations(refreshed.items);
    } catch (err) {
      setRecError(
        err instanceof Error
          ? err.message
          : "Unable to generate recommendations for this session."
      );
    } finally {
      setGeneratingRec(false);
    }
  }

  const dailyAttendance = useMemo(
    () => buildDailyAttendanceSeries(attendance?.sessions ?? []),
    [attendance]
  );
  const highLowDays = useMemo(
    () => findHighLowAttendanceDays(dailyAttendance),
    [dailyAttendance]
  );
  const mealDistribution = useMemo(
    () => buildMealDistribution(attendance),
    [attendance]
  );
  const unitWaste = useMemo(
    () => waste?.by_unit.find((u) => u.unit === activeUnit) ?? null,
    [waste, activeUnit]
  );
  const wasteTrend = useMemo(
    () => buildWasteTrendByUnit(productionRows, activeUnit),
    [productionRows, activeUnit]
  );
  const unitDishes = useMemo(
    () => (waste?.by_dish ?? []).filter((d) => d.unit === activeUnit),
    [waste, activeUnit]
  );
  const unitMeals = useMemo(
    () => (waste?.by_meal ?? []).filter((m) => m.unit === activeUnit),
    [waste, activeUnit]
  );
  const dishRatingSummary = useMemo(
    () => summarizeDishRatings(feedbackSummary?.by_dish),
    [feedbackSummary]
  );
  const commentItems = useMemo(
    () => feedbackItems.filter((f) => Boolean(f.comment?.trim())).slice(0, 8),
    [feedbackItems]
  );
  const insights = useMemo(
    () =>
      buildOperationalInsights({
        dateFrom,
        dateTo,
        attendance,
        waste,
        feedback: feedbackSummary,
      }),
    [dateFrom, dateTo, attendance, waste, feedbackSummary]
  );

  const attendanceDeltaPct = useMemo(() => {
    if (
      !attendance ||
      !prevAttendance ||
      prevAttendance.total_unique_attendance === 0
    ) {
      return null;
    }
    const diff =
      attendance.total_unique_attendance -
      prevAttendance.total_unique_attendance;
    return Number(
      ((diff / prevAttendance.total_unique_attendance) * 100).toFixed(1)
    );
  }, [attendance, prevAttendance]);

  return (
    <div className="space-y-6">
      {/* Shared Date Filter Bar */}
      <section
        className={`rounded-xl border p-4.5 shadow-xs ${isAdmin ? "border-slate-200 bg-white" : "border-[#F1D8C2] bg-white"
          }`}
        aria-label="Analytics Date Filter Bar"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            className={`inline-flex flex-wrap gap-1 rounded-lg border p-1 ${isAdmin ? "border-slate-200 bg-slate-50" : "border-[#F1D8C2] bg-[#FFF8F2]"
              }`}
          >
            {(
              [
                ["today", "Today"],
                ["7d", "Last 7 Days"],
                ["30d", "Last 30 Days"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key)}
                className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${preset === key
                  ? isAdmin
                    ? "bg-[#356AE6] text-white shadow-xs"
                    : "bg-[#FF6A00] text-[#2A0E00] shadow-xs"
                  : isAdmin
                    ? "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"
                    : "text-[#735C4E] hover:text-[#2A0E00] hover:bg-[#FFE2C2]/60"
                  }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="analytics-from"
              className={`text-xs font-semibold ${isAdmin ? "text-slate-500" : "text-[#735C4E]"}`}
            >
              From
            </label>
            <input
              id="analytics-from"
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className={`rounded-md border px-3 py-1.5 font-mono text-xs outline-none ${isAdmin
                ? "border-slate-200 bg-slate-50 text-slate-800 focus:bg-white"
                : "border-[#F1D8C2] bg-[#FFF8F2] text-[#2A0E00] focus:border-[#FF6A00] focus:bg-white"
                }`}
            />
            <label
              htmlFor="analytics-to"
              className={`text-xs font-semibold ${isAdmin ? "text-slate-500" : "text-[#735C4E]"}`}
            >
              To
            </label>
            <input
              id="analytics-to"
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className={`rounded-md border px-3 py-1.5 font-mono text-xs outline-none ${isAdmin
                ? "border-slate-200 bg-slate-50 text-slate-800 focus:bg-white"
                : "border-[#F1D8C2] bg-[#FFF8F2] text-[#2A0E00] focus:border-[#FF6A00] focus:bg-white"
                }`}
            />
            <button
              type="button"
              onClick={applyCustomRange}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold shadow-xs transition ${isAdmin
                ? "bg-[#356AE6] text-white hover:bg-[#2B55BA]"
                : "bg-[#FF6A00] text-[#2A0E00] hover:bg-[#E85E00]"
                }`}
            >
              Apply Range
            </button>
          </div>
        </div>
        <p className={`mt-2.5 font-mono text-[11px] ${isAdmin ? "text-slate-400" : "text-[#735C4E]"}`}>
          Active window (Asia/Kolkata): {dateFrom} to {dateTo}
        </p>
      </section>

      {error && (
        <div
          role="alert"
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-sm ${isAdmin
            ? "border-rose-200 bg-rose-50 text-rose-800"
            : "border-rose-200 bg-rose-50 text-rose-800"
            }`}
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={triggerReload}
            className={`rounded-lg border px-3 py-1 text-xs font-semibold ${isAdmin
              ? "border-rose-300 bg-white text-rose-700 hover:bg-rose-50"
              : "border-rose-300 bg-white text-rose-700 hover:bg-rose-50"
              }`}
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="analytics-loading-skeleton">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className={`h-28 animate-pulse rounded-2xl border p-4 shadow-xs ${isAdmin ? "border-slate-200 bg-white" : "border-[#F1D8C2] bg-white"
                }`}
            >
              <div className={`h-3 w-24 rounded ${isAdmin ? "bg-slate-200" : "bg-[#FFE2C2]"}`} />
              <div className={`mt-4 h-7 w-20 rounded ${isAdmin ? "bg-slate-100" : "bg-[#FFF8F2]"}`} />
            </div>
          ))}
        </div>
      ) : isAdmin ? (
        /* Render Differentiated Admin Strategic Dashboard */
        <AdminAnalyticsView
          dateFrom={dateFrom}
          dateTo={dateTo}
          attendance={attendance}
          prevAttendance={prevAttendance}
          attendanceDeltaPct={attendanceDeltaPct}
          procurement={procurement}
          feedbackSummary={feedbackSummary}
          waste={waste}
          dailyAttendance={dailyAttendance}
          highLowDays={highLowDays}
          mealDistribution={mealDistribution}
          dishRatingSummary={dishRatingSummary}
          insights={insights}
          activeUnit={activeUnit}
          setActiveUnit={setActiveUnit}
          wasteTrend={wasteTrend}
          unitDishes={unitDishes}
          menuAttendanceFeedback={menuAttendanceFeedback}
        />
      ) : (
        /* Render Differentiated Mess Kitchen Operations Dashboard */
        <MessAnalyticsView
          dateFrom={dateFrom}
          dateTo={dateTo}
          attendance={attendance}
          attendanceDeltaPct={attendanceDeltaPct}
          unitWaste={unitWaste}
          activeUnit={activeUnit}
          setActiveUnit={setActiveUnit}
          feedbackSummary={feedbackSummary}
          menuAttendanceFeedback={menuAttendanceFeedback}
          recommendations={recommendations}
          meals={meals}
          unitMeals={unitMeals}
          unitDishes={unitDishes}
          wasteTrend={wasteTrend}
          productionCoverage={productionCoverage}
          feedbackCoverage={feedbackCoverage}
          commentItems={commentItems}
          dishRatingSummary={dishRatingSummary}
          selectedRecSessionId={selectedRecSessionId}
          setSelectedRecSessionId={setSelectedRecSessionId}
          bufferInput={bufferInput}
          setBufferInput={setBufferInput}
          generatingRec={generatingRec}
          recResult={recResult}
          recError={recError}
          handleGenerateRecommendations={handleGenerateRecommendations}
        />
      )}
    </div>
  );
}
