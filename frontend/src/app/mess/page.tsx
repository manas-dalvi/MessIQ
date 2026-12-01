"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useMessAuth } from "@/components/mess/MessAuthContext";
import { MessShell } from "@/components/mess/MessShell";
import { ApiError } from "@/lib/api-client";
import { APP_TIMEZONE, getAppTodayIsoDate } from "@/lib/dashboard";
import { messClient } from "@/lib/mess-client";
import type {
  AttendanceActivityRecord,
  AttendanceSummary,
  FeedbackSummary,
  FoodProductionRecord,
  MealSessionRecord,
  ReconciliationReport,
  WasteReportSummary,
} from "@/lib/types";

interface MessOverviewState {
  todayDate: string;
  todayMeals: MealSessionRecord[];
  todayAttendance: AttendanceSummary;
  reconciliation: ReconciliationReport;
  todayWaste: WasteReportSummary;
  overallWaste: WasteReportSummary;
  feedback: FeedbackSummary;
  recentAttendance: AttendanceActivityRecord[];
  recentProduction: FoodProductionRecord[];
}

function formatDisplayDate(isoDate: string): string {
  try {
    const [year, month, day] = isoDate.split("-").map(Number);
    const d = new Date(year, month - 1, day);
    return new Intl.DateTimeFormat("en-IN", {
      weekday: "long",
      year: "numeric",
      month: "short",
      day: "numeric",
    }).format(d);
  } catch {
    return isoDate;
  }
}

export default function MessOverviewPage() {
  const { user, loading: authLoading } = useMessAuth();
  const [data, setData] = useState<MessOverviewState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    const todayDate = getAppTodayIsoDate();

    try {
      const [
        todayMeals,
        todayAttendance,
        reconciliation,
        todayWaste,
        overallWaste,
        feedback,
        recentAttendance,
        recentProduction,
      ] = await Promise.all([
        messClient.listMeals({ session_date: todayDate, page: 1, page_size: 10 }),
        messClient.getAttendanceSummary({ session_date: todayDate }),
        messClient.getReconciliation(),
        messClient.getWasteReport({ session_date: todayDate }),
        messClient.getWasteReport(),
        messClient.getFeedbackSummary(),
        messClient.listAttendance({ page: 1, page_size: 6 }),
        messClient.listProduction({ page: 1, page_size: 6 }),
      ]);

      setData({
        todayDate,
        todayMeals: todayMeals.items,
        todayAttendance,
        reconciliation,
        todayWaste,
        overallWaste,
        feedback,
        recentAttendance: recentAttendance.items,
        recentProduction: recentProduction.items,
      });
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load mess operations overview."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading || !user) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadOverview();
    });
    return () => {
      active = false;
    };
  }, [authLoading, loadOverview, user]);

  return (
    <MessShell
      title="Kitchen Operations Command Centre"
      subtitle={`Daily hostel mess intelligence (${APP_TIMEZONE}) across meal schedules, attendance verification, leftover logging, and student feedback`}
    >
      {loading ? (
        <div className="space-y-6" aria-label="Loading mess operations dashboard">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="rounded-xl border border-[#F1D8C2] bg-white p-5 shadow-xs h-32 animate-pulse"
              >
                <div className="h-3 w-28 rounded bg-[#FFE2C2]" />
                <div className="mt-4 h-8 w-16 rounded bg-[#FFF8F2]" />
                <div className="mt-3 h-3 w-36 rounded bg-[#FFF8F2]" />
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-[#F1D8C2] bg-white p-6 shadow-xs h-44 animate-pulse" />
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-500/10 p-6 text-rose-800 shadow-xs">
          <p className="text-sm font-bold">Failed to load operations overview</p>
          <p className="mt-1 text-sm">{error}</p>
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="mt-4 rounded-lg bg-[#FF6A00] px-4 py-2 text-xs font-semibold text-[#2A0E00] shadow-xs transition hover:bg-[#E85E00]"
          >
            Retry
          </button>
        </div>
      ) : data ? (
        <div className="space-y-7">
          {/* Operational Status Banner */}
          <div className="rounded-xl border border-[#F1D8C2] bg-white p-4.5 shadow-xs flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FF6A00] text-[#2A0E00] shadow-xs">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-[#2A0E00]">
                    {formatDisplayDate(data.todayDate)}
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-emerald-700">
                    · Live Operational Day
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-[#735C4E]">
                  Hostel Kitchen Desk • Timezone: {APP_TIMEZONE} • Meal check-in and waste tracking active
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              <Link
                href="/mess/attendance"
                className="rounded-lg border border-[#F1D8C2] bg-white px-3.5 py-2 text-xs font-semibold text-[#2A0E00] shadow-xs hover:bg-[#FFF8F2] transition"
              >
                RFID Terminal
              </Link>
              <Link
                href="/mess/production"
                className="rounded-lg bg-[#FF6A00] px-4 py-2 text-xs font-semibold text-[#2A0E00] shadow-xs hover:bg-[#E85E00] transition"
              >
                + Log Production
              </Link>
            </div>
          </div>

          {/* Top KPI Command Row */}
          <section aria-label="Operations Key Metrics">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {/* Hero Card: Verified Attendance */}
              <div className="flex flex-col justify-between rounded-xl border border-[#FFB36B] bg-gradient-to-br from-white to-[#FFF8F2] p-5 shadow-xs text-[#2A0E00]">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold tracking-wider text-[#A63A00] uppercase">
                      Verified Attendance
                    </span>
                    <span className="flex items-center gap-1.5 font-mono text-[10px] text-[#735C4E]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#FF6A00]" />
                      Today
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-3xl font-bold tracking-tight text-[#2A0E00]">
                    {data.todayAttendance.total_unique_attendance}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#735C4E]">
                    <span>B: {data.todayAttendance.breakfast_attendance}</span>
                    <span>·</span>
                    <span>L: {data.todayAttendance.lunch_attendance}</span>
                    <span>·</span>
                    <span>D: {data.todayAttendance.dinner_attendance}</span>
                  </div>
                </div>
                <div className="mt-4 border-t border-[#F1D8C2] pt-3">
                  <Link
                    href="/mess/attendance"
                    className="flex items-center justify-between text-xs font-semibold text-[#A63A00] hover:text-[#2A0E00] transition"
                  >
                    <span>Attendance Terminal</span>
                    <span>&rarr;</span>
                  </Link>
                </div>
              </div>

              {/* Card 2: Today's Meal Sessions */}
              <div className="flex flex-col justify-between rounded-xl border border-[#F1D8C2] bg-white p-5 shadow-xs transition hover:bg-[#FFF8F2]">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold tracking-wider text-[#735C4E] uppercase">
                      Today&apos;s Meals
                    </span>
                    <span className="font-mono text-[10px] text-[#735C4E]">
                      {data.todayDate}
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-3xl font-bold tracking-tight text-[#2A0E00]">
                    {data.todayMeals.length}
                  </p>
                  <p className="mt-1 text-xs text-[#735C4E]">
                    {data.todayMeals.length > 0
                      ? data.todayMeals.map((m) => m.meal_type).join(" · ")
                      : "No scheduled meals today"}
                  </p>
                </div>
                <div className="mt-4 border-t border-[#F1D8C2] pt-3">
                  <Link
                    href="/mess/meals"
                    className="flex items-center justify-between text-xs font-semibold text-[#A63A00] hover:underline"
                  >
                    <span>View Scheduled Sessions</span>
                    <span>&rarr;</span>
                  </Link>
                </div>
              </div>

              {/* Card 3: Unresolved Swipe Issues */}
              <div className="flex flex-col justify-between rounded-xl border border-[#F1D8C2] bg-white p-5 shadow-xs transition hover:bg-[#FFF8F2]">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold tracking-wider text-[#735C4E] uppercase">
                      Reconciliation Queue
                    </span>
                    <span
                      className={`font-mono text-[10px] font-semibold ${data.reconciliation.unresolved_attempts > 0
                        ? "text-amber-700"
                        : "text-emerald-700"
                        }`}
                    >
                      {data.reconciliation.unresolved_attempts > 0 ? "Requires Action" : "Clear"}
                    </span>
                  </div>
                  <p
                    className={`mt-2 font-mono text-3xl font-bold tracking-tight ${data.reconciliation.unresolved_attempts > 0
                      ? "text-amber-700"
                      : "text-[#2A0E00]"
                      }`}
                  >
                    {data.reconciliation.unresolved_attempts}
                  </p>
                  <p className="mt-1 text-xs text-[#735C4E]">
                    {data.reconciliation.failed_swipes} failed ·{" "}
                    {data.reconciliation.unmapped_swipes} unmapped ·{" "}
                    {data.reconciliation.duplicate_swipes} duplicate
                  </p>
                  <p className="mt-0.5 text-[10px] text-[#848C94]">
                    Unique unresolved swipe events (flags may overlap)
                  </p>
                </div>
                <div className="mt-4 border-t border-[#F1D8C2] pt-3">
                  <Link
                    href="/mess/attendance"
                    className="flex items-center justify-between text-xs font-semibold text-amber-700 hover:underline"
                  >
                    <span>Reconcile Exceptions</span>
                    <span>&rarr;</span>
                  </Link>
                </div>
              </div>

              {/* Card 4: Student Feedback Rating */}
              <div className="flex flex-col justify-between rounded-xl border border-[#F1D8C2] bg-white p-5 shadow-xs transition hover:bg-[#FFF8F2]">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold tracking-wider text-[#735C4E] uppercase">
                      Student Satisfaction
                    </span>
                    <span className="font-mono text-[10px] text-amber-500">
                      ★★★★★
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-3xl font-bold tracking-tight text-[#2A0E00]">
                    {data.feedback.average_rating
                      ? `${Number(data.feedback.average_rating).toFixed(2)}`
                      : "—"}
                    <span className="text-base font-normal text-[#848C94]"> / 5</span>
                  </p>
                  <p className="mt-1 text-xs text-[#735C4E]">
                    {data.feedback.total_responses} responses across{" "}
                    {data.feedback.unique_sessions_covered} sessions
                  </p>
                </div>
                <div className="mt-4 border-t border-[#F1D8C2] pt-3">
                  <Link
                    href="/mess/feedback"
                    className="flex items-center justify-between text-xs font-semibold text-[#A63A00] hover:underline"
                  >
                    <span>Browse Student Reviews</span>
                    <span>&rarr;</span>
                  </Link>
                </div>
              </div>
            </div>
          </section>

          {/* Quick Operational Action Tray */}
          <section aria-label="Operational Quick Actions">
            <h2 className="text-base font-bold text-[#2A0E00]">
              Operational Quick Actions
            </h2>
            <div className="mt-3 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              <Link
                href="/mess/attendance"
                className="group flex flex-col justify-between rounded-xl border border-[#F1D8C2] bg-white p-4.5 shadow-xs transition hover:border-[#FFB36B] hover:shadow-sm"
              >
                <div>
                  <div className="flex h-9 w-9 items-center justify-center rounded-md bg-[#FF6A00]/15 text-[#A63A00] transition group-hover:bg-[#FF6A00] group-hover:text-white">
                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                    </svg>
                  </div>
                  <h3 className="mt-3 text-sm font-bold text-[#2A0E00] group-hover:text-[#A63A00]">
                    Manual Attendance
                  </h3>
                  <p className="mt-1 text-xs text-[#735C4E]">
                    Override check-in for students with forgotten or malfunctioning cards.
                  </p>
                </div>
                <span className="mt-3 inline-flex items-center text-xs font-semibold text-[#A63A00]">
                  Open Entry Form &rarr;
                </span>
              </Link>

              <Link
                href="/mess/production"
                className="group flex flex-col justify-between rounded-xl border border-[#F1D8C2] bg-white p-4.5 shadow-xs transition hover:border-[#FFB36B] hover:shadow-sm"
              >
                <div>
                  <div className="flex h-9 w-9 items-center justify-center rounded-md bg-[#FF6A00]/15 text-[#A63A00] transition group-hover:bg-[#FF6A00] group-hover:text-white">
                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3v11.25A2.25 2.25 0 006 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0118 16.5h-2.25m-7.5 0h7.5m-7.5 0l-1 3m8.5-3l1 3m0 0l.5 1.5m-.5-1.5h-9.5m0 0l-.5 1.5" />
                    </svg>
                  </div>
                  <h3 className="mt-3 text-sm font-bold text-[#2A0E00] group-hover:text-[#A63A00]">
                    Log Production &amp; Leftovers
                  </h3>
                  <p className="mt-1 text-xs text-[#735C4E]">
                    Record prepared batch sizes and end-of-service surplus per dish.
                  </p>
                </div>
                <span className="mt-3 inline-flex items-center text-xs font-semibold text-[#A63A00]">
                  Open Production Log &rarr;
                </span>
              </Link>

              <Link
                href="/mess/recommendations"
                className="group flex flex-col justify-between rounded-xl border border-[#F1D8C2] bg-white p-4.5 shadow-xs transition hover:border-[#FFB36B] hover:shadow-sm"
              >
                <div>
                  <div className="flex h-9 w-9 items-center justify-center rounded-md bg-[#FF6A00]/15 text-[#A63A00] transition group-hover:bg-[#FF6A00] group-hover:text-white">
                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z" />
                    </svg>
                  </div>
                  <h3 className="mt-3 text-sm font-bold text-[#2A0E00] group-hover:text-[#A63A00]">
                    Prep Recommendations
                  </h3>
                  <p className="mt-1 text-xs text-[#735C4E]">
                    Explainable demand forecast suggesting safe preparation targets.
                  </p>
                </div>
                <span className="mt-3 inline-flex items-center text-xs font-semibold text-[#A63A00]">
                  Generate Forecast &rarr;
                </span>
              </Link>

              <Link
                href="/mess/procurement"
                className="group flex flex-col justify-between rounded-xl border border-[#F1D8C2] bg-white p-4.5 shadow-xs transition hover:border-[#FFB36B] hover:shadow-sm"
              >
                <div>
                  <div className="flex h-9 w-9 items-center justify-center rounded-md bg-[#FF6A00]/15 text-[#A63A00] transition group-hover:bg-[#FF6A00] group-hover:text-white">
                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18.75a60.07 60.07 0 0115.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 013 6H2.25m0 0v10.5m0 0a3 3 0 003 3h13.5a3 3 0 003-3V6.75a3 3 0 00-3-3H6.75a3 3 0 00-3 3z" />
                    </svg>
                  </div>
                  <h3 className="mt-3 text-sm font-bold text-[#2A0E00] group-hover:text-[#A63A00]">
                    Kitchen Procurement
                  </h3>
                  <p className="mt-1 text-xs text-[#735C4E]">
                    Review raw material supplies, unit costs, invoice dates, and vendor notes.
                  </p>
                </div>
                <span className="mt-3 inline-flex items-center text-xs font-semibold text-[#A63A00]">
                  View Invoices &rarr;
                </span>
              </Link>
            </div>
          </section>

          {/* Food Production & Waste Summary Panel */}
          <section className="rounded-xl border border-[#F1D8C2] bg-white p-6 shadow-xs">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-[#F1D8C2] pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold text-[#2A0E00]">
                    Food Production &amp; Leftover Intelligence
                  </h2>
                  <span className="font-mono text-[11px] font-semibold text-emerald-700">
                    · Units Separated
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#735C4E]">
                  Today ({data.todayDate}): {data.todayWaste.total_records} entries · Overall logged:{" "}
                  {data.overallWaste.total_records} entries. Estimated consumed = prepared &minus; leftover.
                </p>
              </div>
              <Link
                href="/mess/production"
                className="text-xs font-semibold text-[#A63A00] hover:underline"
              >
                Open Full Production Ledger &rarr;
              </Link>
            </div>

            {data.overallWaste.by_unit.length === 0 ? (
              <div className="mt-5 rounded-xl border border-dashed border-[#F1D8C2] bg-[#FFF8F2] p-8 text-center text-xs text-[#735C4E]">
                No food production records logged yet. Use the Production Log to record kitchen batches.
              </div>
            ) : (
              <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
                {(data.todayWaste.by_unit.length > 0
                  ? data.todayWaste.by_unit
                  : data.overallWaste.by_unit
                ).map((u) => {
                  const wasteNum = Number(u.waste_percentage);
                  return (
                    <div
                      key={u.unit}
                      className="flex flex-col justify-between rounded-xl border border-[#F1D8C2] bg-[#FFF8F2] p-4.5"
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-xs font-bold text-[#A63A00] uppercase">
                            {u.unit} ({data.todayWaste.by_unit.length > 0 ? "Today" : "Cumulative"})
                          </span>
                          <span className="font-mono text-xs text-[#735C4E]">
                            {u.record_count} entries
                          </span>
                        </div>

                        <div className="mt-4 space-y-2 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="text-[#735C4E]">Prepared</span>
                            <span className="font-mono font-semibold text-[#2A0E00]">
                              {u.prepared_quantity} {u.unit}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-[#735C4E]">Leftover</span>
                            <span className="font-mono font-semibold text-[#2A0E00]">
                              {u.leftover_quantity} {u.unit}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-[#735C4E]">Est. Consumed</span>
                            <span className="font-mono font-semibold text-[#A63A00]">
                              {u.estimated_consumed_quantity} {u.unit}
                            </span>
                          </div>
                          <div className="flex items-center justify-between border-t border-[#F1D8C2] pt-1.5">
                            <span className="text-[#735C4E]">Avg Waste / Attendee</span>
                            <span className="font-mono font-semibold text-[#2A0E00]">
                              {u.average_waste_per_attendee !== null
                                ? `${u.average_waste_per_attendee} ${u.unit}`
                                : "—"}
                            </span>
                          </div>
                        </div>

                        <div className="mt-3">
                          <div className="mb-1 flex items-center justify-between text-[10px] font-mono text-[#735C4E]">
                            <span>Consumed {Math.max(0, 100 - wasteNum).toFixed(1)}%</span>
                            <span>Leftover {wasteNum.toFixed(1)}%</span>
                          </div>
                          <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#FFE2C2]">
                            <div
                              className="bg-[#FF6A00]"
                              style={{
                                width: `${Math.max(0, Math.min(100, 100 - wasteNum))}%`,
                              }}
                              title={`Consumed: ${(100 - wasteNum).toFixed(1)}%`}
                            />
                            <div
                              className="bg-[#64748B]"
                              style={{
                                width: `${Math.max(0, Math.min(100, wasteNum))}%`,
                              }}
                              title={`Leftover: ${wasteNum}%`}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-[#F1D8C2] pt-3 text-xs">
                        <span className="text-[#735C4E]">Waste Ratio</span>
                        <span
                          className={`font-mono text-sm font-bold ${wasteNum > 15
                            ? "text-amber-700"
                            : wasteNum > 5
                              ? "text-amber-700"
                              : "text-emerald-700"
                            }`}
                        >
                          {u.waste_percentage}%
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Recent Operational Activity Grid */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="rounded-xl border border-[#F1D8C2] bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between border-b border-[#F1D8C2] pb-3">
                <div>
                  <h3 className="text-base font-bold text-[#2A0E00]">
                    Recent Verified Check-Ins
                  </h3>
                  <p className="text-[11px] text-[#735C4E]">
                    Live meal attendance records across sessions
                  </p>
                </div>
                <Link
                  href="/mess/attendance"
                  className="text-xs font-semibold text-[#A63A00] hover:underline"
                >
                  Full Terminal &rarr;
                </Link>
              </div>

              {data.recentAttendance.length === 0 ? (
                <p className="mt-4 text-xs text-[#735C4E]">No attendance records logged.</p>
              ) : (
                <ul className="mt-4 divide-y divide-[#F1D8C2] text-xs">
                  {data.recentAttendance.map((a) => (
                    <li key={a.id} className="flex items-center justify-between py-2.5">
                      <div>
                        <p className="font-semibold text-[#2A0E00]">{a.student.name}</p>
                        <p className="font-mono text-[11px] text-[#735C4E]">
                          {a.student.student_code} · {a.session.session_date} ({a.session.meal_type})
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] text-[#848C94] uppercase">
                          {a.source}
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-emerald-700">
                          {a.verification_status}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-[#F1D8C2] bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between border-b border-[#F1D8C2] pb-3">
                <div>
                  <h3 className="text-base font-bold text-[#2A0E00]">
                    Recent Production Batches
                  </h3>
                  <p className="text-[11px] text-[#735C4E]">
                    Prepared quantities and recorded leftover metrics
                  </p>
                </div>
                <Link
                  href="/mess/production"
                  className="text-xs font-semibold text-[#A63A00] hover:underline"
                >
                  Production Desk &rarr;
                </Link>
              </div>

              {data.recentProduction.length === 0 ? (
                <p className="mt-4 text-xs text-[#735C4E]">No production logs recorded yet.</p>
              ) : (
                <ul className="mt-4 divide-y divide-[#F1D8C2] text-xs">
                  {data.recentProduction.map((p) => (
                    <li key={p.id} className="flex items-center justify-between py-2.5">
                      <div>
                        <p className="font-semibold text-[#2A0E00]">{p.menu_item.name}</p>
                        <p className="font-mono text-[11px] text-[#735C4E]">
                          {p.session.session_date} ({p.session.meal_type}) · Prep: {p.prepared_quantity} {p.unit} · Left: {p.leftover_quantity} {p.unit}
                        </p>
                      </div>
                      <span
                        className={`font-mono text-[11px] font-bold ${Number(p.waste_percentage) > 15
                          ? "text-amber-700"
                          : "text-[#2A0E00]"
                          }`}
                      >
                        {p.waste_percentage}% waste
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </MessShell>
  );
}
