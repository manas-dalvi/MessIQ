"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAdminAuth } from "@/components/admin/AdminAuthContext";
import { AdminShell } from "@/components/admin/AdminShell";
import { ApiError, apiClient } from "@/lib/api-client";
import {
  APP_TIMEZONE,
  type DailyAttendancePoint,
  buildAttendanceTrend,
  getAppTodayIsoDate,
  shiftIsoDate,
} from "@/lib/dashboard";
import type {
  AttendanceActivityRecord,
  AttendanceSummary,
  FeedbackSummary,
  FoodProductionRecord,
  MealSessionRecord,
  ProcurementSummary,
  WasteReportSummary,
} from "@/lib/types";

interface AdminDashboardState {
  todayDate: string;
  sevenDaysAgo: string;
  totalStudents: number;
  activeStudents: number;
  activeMessStaff: number;
  todayMeals: MealSessionRecord[];
  todayAttendance: AttendanceSummary;
  sevenDayTrend: DailyAttendancePoint[];
  todayWaste: WasteReportSummary;
  sevenDayWaste: WasteReportSummary;
  feedback: FeedbackSummary;
  procurement: ProcurementSummary;
  recentMeals: MealSessionRecord[];
  recentAttendance: AttendanceActivityRecord[];
  recentProduction: FoodProductionRecord[];
}

function formatNumber(n: number): string {
  return new Intl.NumberFormat("en-IN").format(n);
}

function formatCurrency(n: number | string): string {
  const num = typeof n === "number" ? n : Number(n);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(num);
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

export default function AdminOverviewPage() {
  const { user, loading: authLoading } = useAdminAuth();
  const [data, setData] = useState<AdminDashboardState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [wasteScope, setWasteScope] = useState<"today" | "7d">("today");
  const [hoveredDay, setHoveredDay] = useState<DailyAttendancePoint | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);

    const todayDate = getAppTodayIsoDate();
    const sevenDaysAgo = shiftIsoDate(todayDate, -6);

    try {
      const [
        allStudents,
        activeStudents,
        activeMessStaff,
        todayMeals,
        todayAttendance,
        sevenDayAttendance,
        todayWaste,
        sevenDayWaste,
        feedback,
        procurement,
        recentMeals,
        recentAttendance,
        recentProduction,
      ] = await Promise.all([
        apiClient.listStudents({ page: 1, page_size: 1 }),
        apiClient.listStudents({ is_active: "true", page: 1, page_size: 1 }),
        apiClient.listStaff({ role: "mess_staff", is_active: "true", page: 1, page_size: 1 }),
        apiClient.listMealsByDate(todayDate),
        apiClient.getAttendanceSummary({ session_date: todayDate }),
        apiClient.getAttendanceSummary({ date_from: sevenDaysAgo, date_to: todayDate }),
        apiClient.getWasteReport({ session_date: todayDate }),
        apiClient.getWasteReport({ date_from: sevenDaysAgo, date_to: todayDate }),
        apiClient.getFeedbackSummary(),
        apiClient.getProcurementSummary(),
        apiClient.listMealSessions({ page: 1, page_size: 5 }),
        apiClient.listRecentAttendance(5),
        apiClient.listProduction({ page: 1, page_size: 5 }),
      ]);

      setData({
        todayDate,
        sevenDaysAgo,
        totalStudents: allStudents.total,
        activeStudents: activeStudents.total,
        activeMessStaff: activeMessStaff.total,
        todayMeals: todayMeals.items,
        todayAttendance,
        sevenDayTrend: buildAttendanceTrend(
          sevenDayAttendance.sessions,
          sevenDaysAgo,
          todayDate
        ),
        todayWaste,
        sevenDayWaste,
        feedback,
        procurement,
        recentMeals: recentMeals.items,
        recentAttendance: recentAttendance.items,
        recentProduction: recentProduction.items,
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Unable to load dashboard metrics from the backend.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading || user?.role !== "admin") {
      return;
    }
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        void loadDashboard();
      }
    });
    return () => {
      active = false;
    };
  }, [authLoading, loadDashboard, user?.role]);

  const activeWasteReport =
    data === null
      ? null
      : wasteScope === "today"
        ? data.todayWaste
        : data.sevenDayWaste;

  const maxTrendTotal =
    data?.sevenDayTrend.reduce((max, pt) => Math.max(max, pt.total), 0) ?? 0;

  return (
    <AdminShell
      title="Executive Operations Overview"
      subtitle={`Comprehensive hostel mess intelligence (${APP_TIMEZONE}) across student enrollment, attendance performance, food waste metrics, and kitchen procurement`}
    >
      {loading ? (
        <div className="space-y-6" aria-label="Loading dashboard">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div
                key={idx}
                className="h-32 animate-pulse rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs"
              >
                <div className="h-3 w-24 rounded bg-[#E2E8F0]" />
                <div className="mt-4 h-7 w-20 rounded bg-[#CBD5E1]" />
                <div className="mt-3 h-3 w-32 rounded bg-[#E2E8F0]" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="h-64 animate-pulse rounded-xl border border-[#E2E8F0] bg-white p-5" />
            <div className="h-64 animate-pulse rounded-xl border border-[#E2E8F0] bg-white p-5" />
          </div>
        </div>
      ) : error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-red-700">
          <p className="text-sm font-semibold">Failed to load dashboard metrics</p>
          <p className="mt-1 text-sm">{error}</p>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="mt-4 rounded-lg bg-[#356AE6] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#2655BF]"
          >
            Retry
          </button>
        </div>
      ) : data ? (
        <div className="space-y-6">
          {/* Executive Date & Status Banner */}
          <div className="flex flex-col justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4.5 shadow-xs sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#356AE6] text-white shadow-xs">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3v11.25A2.25 2.25 0 006 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0118 16.5h-2.25m-7.5 0h7.5" />
                </svg>
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-sans text-base font-bold text-[#17243A]">
                    Hostel Administration Command
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-[#356AE6]">
                    {formatDisplayDate(data.todayDate)}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  Enforcing RFID authentication, food waste transparency, and budget oversight.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              <Link
                href="/admin/analytics"
                className="rounded-lg bg-[#356AE6] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#2655BF]"
              >
                Analytics Desk &rarr;
              </Link>
            </div>
          </div>

          {/* Overview KPI Cards */}
          <section aria-label="Executive Overview Metrics">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-5">
              {/* Hero Card: Active RFID Students */}
              <div className="flex flex-col justify-between rounded-xl border border-[#243656] bg-gradient-to-br from-[#17243A] to-[#1F3354] p-5 text-white shadow-sm">
                <div>
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-semibold tracking-wider text-[#8DB7FF] uppercase">
                      Active Swipers
                    </p>
                    <span className="font-mono text-[11px] font-semibold text-[#8DB7FF]">
                      {data.totalStudents > 0
                        ? `${Math.round((data.activeStudents / data.totalStudents) * 100)}%`
                        : "0%"}
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-3xl font-bold tracking-tight text-white">
                    {formatNumber(data.activeStudents)}
                  </p>
                  <p className="mt-1 text-xs text-[#8DB7FF]">
                    Eligible for RFID meal swipes
                  </p>
                </div>
                <div className="mt-4 border-t border-white/15 pt-2.5">
                  <span className="font-mono text-[11px] text-[#8DB7FF]">
                    {data.totalStudents - data.activeStudents} inactive accounts
                  </span>
                </div>
              </div>

              {/* Card 2: Total Students */}
              <div className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs transition hover:border-[#CBD5E1]">
                <div>
                  <p className="text-[11px] font-semibold tracking-wider text-[#64748B] uppercase">
                    Total Students
                  </p>
                  <p className="mt-2 font-mono text-3xl font-bold tracking-tight text-[#17243A]">
                    {formatNumber(data.totalStudents)}
                  </p>
                  <p className="mt-1 text-xs text-[#64748B]">
                    Registered in hostel roster
                  </p>
                </div>
                <div className="mt-4 border-t border-[#E2E8F0] pt-2.5">
                  <Link
                    href="/admin/students"
                    className="text-xs font-semibold text-[#356AE6] hover:underline"
                  >
                    Manage Roster &rarr;
                  </Link>
                </div>
              </div>

              {/* Card 3: Active Mess Staff */}
              <div className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs transition hover:border-[#CBD5E1]">
                <div>
                  <p className="text-[11px] font-semibold tracking-wider text-[#64748B] uppercase">
                    Kitchen Staff
                  </p>
                  <p className="mt-2 font-mono text-3xl font-bold tracking-tight text-[#17243A]">
                    {formatNumber(data.activeMessStaff)}
                  </p>
                  <p className="mt-1 text-xs text-[#64748B]">
                    Active mess operations accounts
                  </p>
                </div>
                <div className="mt-4 border-t border-[#E2E8F0] pt-2.5">
                  <Link
                    href="/admin/staff"
                    className="text-xs font-semibold text-[#356AE6] hover:underline"
                  >
                    Manage Staff &rarr;
                  </Link>
                </div>
              </div>

              {/* Card 4: Today's Scheduled Meals */}
              <div className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs transition hover:border-[#CBD5E1]">
                <div>
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-semibold tracking-wider text-[#64748B] uppercase">
                      Today&apos;s Meals
                    </p>
                    <span className="font-mono text-[10px] text-[#64748B]">
                      {data.todayDate}
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-3xl font-bold tracking-tight text-[#17243A]">
                    {formatNumber(data.todayMeals.length)}
                  </p>
                  <p className="mt-1 text-xs text-[#64748B]">
                    {data.todayMeals.length > 0
                      ? data.todayMeals.map((m) => m.meal_type).join(" · ")
                      : "None scheduled"}
                  </p>
                </div>
                <div className="mt-4 border-t border-[#E2E8F0] pt-2.5">
                  <Link
                    href="/admin/meals"
                    className="text-xs font-semibold text-[#356AE6] hover:underline"
                  >
                    View Schedules &rarr;
                  </Link>
                </div>
              </div>

              {/* Card 5: Today's Verified Attendance */}
              <div className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs transition hover:border-[#CBD5E1]">
                <div>
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-semibold tracking-wider text-[#64748B] uppercase">
                      Today&apos;s Swipes
                    </p>
                    <span className="flex items-center gap-1 font-mono text-[10px] font-semibold text-[#356AE6]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#356AE6]" />
                      Verified
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-3xl font-bold tracking-tight text-[#17243A]">
                    {formatNumber(data.todayAttendance.total_unique_attendance)}
                  </p>
                  <p className="mt-1 text-xs text-[#64748B]">
                    Unique student check-ins
                  </p>
                </div>
                <div className="mt-4 border-t border-[#E2E8F0] pt-2.5">
                  <span className="font-mono text-[11px] text-[#64748B]">
                    B: {data.todayAttendance.breakfast_attendance} · L: {data.todayAttendance.lunch_attendance} · D: {data.todayAttendance.dinner_attendance}
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* Meal Attendance Analytics & 7-Day Trend */}
          <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Today's Attendance Breakdown */}
            <div className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xs lg:col-span-5">
              <div>
                <div className="flex items-center justify-between">
                  <h2 className="font-sans text-base font-bold text-[#17243A]">
                    Today&apos;s Meal Performance
                  </h2>
                  <span className="font-mono text-xs text-[#64748B]">
                    {data.todayDate}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#64748B]">
                  Unique verified student check-ins per meal session.
                </p>

                <div className="mt-5 grid grid-cols-2 gap-3">
                  <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-[#64748B]">Breakfast</p>
                      <span className="h-2.5 w-2.5 rounded-full bg-[#F0A44B]" />
                    </div>
                    <p className="mt-2 font-mono text-2xl font-bold text-[#17243A]">
                      {formatNumber(data.todayAttendance.breakfast_attendance)}
                    </p>
                  </div>

                  <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-[#64748B]">Lunch</p>
                      <span className="h-2.5 w-2.5 rounded-full bg-[#356AE6]" />
                    </div>
                    <p className="mt-2 font-mono text-2xl font-bold text-[#17243A]">
                      {formatNumber(data.todayAttendance.lunch_attendance)}
                    </p>
                  </div>

                  <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-[#64748B]">Dinner</p>
                      <span className="h-2.5 w-2.5 rounded-full bg-[#17243A]" />
                    </div>
                    <p className="mt-2 font-mono text-2xl font-bold text-[#17243A]">
                      {formatNumber(data.todayAttendance.dinner_attendance)}
                    </p>
                  </div>

                  <div className="rounded-lg border border-[#356AE6]/25 bg-[#EEF4FF] p-3.5">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-[#356AE6]">Total Day</p>
                      <span className="h-2.5 w-2.5 rounded-full bg-[#356AE6]" />
                    </div>
                    <p className="mt-2 font-mono text-2xl font-bold text-[#356AE6]">
                      {formatNumber(data.todayAttendance.total_unique_attendance)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-4 text-xs text-[#64748B]">
                <div className="flex items-center gap-1.5">
                  <span>Student Sentiment:</span>
                  <span className="font-mono font-bold text-[#F0A44B]">
                    {data.feedback.average_rating
                      ? `★ ${Number(data.feedback.average_rating).toFixed(2)} / 5`
                      : "—"}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span>Procurement Spend:</span>
                  <span className="font-mono font-bold text-[#17243A]">
                    {formatCurrency(data.procurement.total_cost ?? 0)}
                  </span>
                </div>
              </div>
            </div>

            {/* 7-Day Attendance Trend Chart */}
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xs lg:col-span-7">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="font-sans text-base font-bold text-[#17243A]">
                    7-Day Attendance Trend
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    <span className="font-mono">{data.sevenDaysAgo}</span> to{" "}
                    <span className="font-mono">{data.todayDate}</span> (Asia/Kolkata)
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-[#64748B]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#F0A44B]" />
                    Breakfast
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#356AE6]" />
                    Lunch
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#17243A]" />
                    Dinner
                  </span>
                </div>
              </div>

              <div className="mt-2 h-5">
                {hoveredDay && (
                  <p className="font-mono text-[11px] font-semibold text-[#356AE6]">
                    {hoveredDay.date} · Total {hoveredDay.total} (B {hoveredDay.breakfast} · L {hoveredDay.lunch} · D {hoveredDay.dinner})
                  </p>
                )}
              </div>

              {maxTrendTotal === 0 ? (
                <div className="mt-4 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-8 text-center text-xs text-[#64748B]">
                  No attendance records recorded in the last 7 days.
                </div>
              ) : (
                <div
                  className="mt-2 grid grid-cols-7 gap-2 sm:gap-3"
                  role="img"
                  aria-label="7-day attendance bar chart"
                  onMouseLeave={() => setHoveredDay(null)}
                >
                  {data.sevenDayTrend.map((pt) => {
                    const heightPct =
                      maxTrendTotal > 0 ? Math.round((pt.total / maxTrendTotal) * 100) : 0;
                    const bPct = pt.total > 0 ? (pt.breakfast / pt.total) * 100 : 0;
                    const lPct = pt.total > 0 ? (pt.lunch / pt.total) * 100 : 0;
                    const dPct = pt.total > 0 ? (pt.dinner / pt.total) * 100 : 0;

                    return (
                      <button
                        key={pt.date}
                        type="button"
                        onMouseEnter={() => setHoveredDay(pt)}
                        onFocus={() => setHoveredDay(pt)}
                        className="flex flex-col items-center rounded-lg p-1 transition hover:bg-[#F1F5F9] focus:bg-[#F1F5F9] focus:outline-none"
                      >
                        <span className="font-mono text-[11px] font-bold text-[#17243A]">
                          {pt.total}
                        </span>
                        <div className="mt-1.5 flex h-40 w-full max-w-11 flex-col justify-end rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5">
                          {pt.total > 0 && (
                            <div
                              className="mq-bar-anim flex w-full flex-col overflow-hidden rounded-md"
                              style={{ height: `${Math.max(8, heightPct)}%` }}
                              title={`${pt.date}: Total ${pt.total} (Breakfast: ${pt.breakfast}, Lunch: ${pt.lunch}, Dinner: ${pt.dinner})`}
                            >
                              {pt.dinner > 0 && (
                                <div
                                  className="w-full bg-[#17243A]"
                                  style={{ height: `${dPct}%` }}
                                />
                              )}
                              {pt.lunch > 0 && (
                                <div
                                  className="w-full bg-[#356AE6]"
                                  style={{ height: `${lPct}%` }}
                                />
                              )}
                              {pt.breakfast > 0 && (
                                <div
                                  className="w-full bg-[#F0A44B]"
                                  style={{ height: `${bPct}%` }}
                                />
                              )}
                            </div>
                          )}
                        </div>
                        <span className="mt-2 font-mono text-[10px] font-medium text-[#64748B]">
                          {pt.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Food Waste Intelligence by Unit */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xs">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-sans text-base font-bold text-[#17243A]">
                    Food Waste &amp; Production Intelligence
                  </h2>
                  <span className="font-mono text-[11px] font-semibold text-[#356AE6]">
                    · Strict Unit Isolation
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#64748B]">
                  Estimated consumption = prepared &minus; leftover. Units (kg, liters, portions) are never mathematically combined.
                </p>
              </div>

              {/* Pill Scope Toggle */}
              <div className="inline-flex rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setWasteScope("today")}
                  className={`rounded-md px-3 py-1 font-semibold transition ${
                    wasteScope === "today"
                      ? "bg-[#356AE6] text-white shadow-xs"
                      : "text-[#64748B] hover:text-[#17243A]"
                  }`}
                >
                  Today ({data.todayDate})
                </button>
                <button
                  type="button"
                  onClick={() => setWasteScope("7d")}
                  className={`rounded-md px-3 py-1 font-semibold transition ${
                    wasteScope === "7d"
                      ? "bg-[#356AE6] text-white shadow-xs"
                      : "text-[#64748B] hover:text-[#17243A]"
                  }`}
                >
                  Last 7 Days
                </button>
              </div>
            </div>

            {!activeWasteReport || activeWasteReport.by_unit.length === 0 ? (
              <div className="mt-5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-8 text-center text-xs text-[#64748B]">
                {wasteScope === "today"
                  ? `No food production records logged for today (${data.todayDate}). Prepared: 0, Leftover: 0, Waste: 0.00%.`
                  : "No food production records logged in the last 7 days."}
              </div>
            ) : (
              <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
                {activeWasteReport.by_unit.map((unitRow) => {
                  const wasteNum = Number(unitRow.waste_percentage);
                  return (
                    <div
                      key={unitRow.unit}
                      className="flex flex-col justify-between rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4.5"
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="rounded-md bg-[#EEF4FF] px-2.5 py-1 font-mono text-xs font-bold text-[#356AE6] uppercase">
                            {unitRow.unit}
                          </span>
                          <span className="font-mono text-xs text-[#64748B]">
                            {formatNumber(unitRow.record_count)} entries
                          </span>
                        </div>

                        <div className="mt-4 space-y-2 text-xs">
                          <div className="flex justify-between">
                            <span className="text-[#64748B]">Prepared</span>
                            <span className="font-mono font-semibold text-[#17243A]">
                              {unitRow.prepared_quantity} {unitRow.unit}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[#64748B]">Leftover</span>
                            <span className="font-mono font-semibold text-[#17243A]">
                              {unitRow.leftover_quantity} {unitRow.unit}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[#64748B]">Est. Consumed</span>
                            <span className="font-mono font-semibold text-[#356AE6]">
                              {unitRow.estimated_consumed_quantity} {unitRow.unit}
                            </span>
                          </div>
                          <div className="flex justify-between border-t border-[#E2E8F0] pt-1.5">
                            <span className="text-[#64748B]">Avg Waste / Attendee</span>
                            <span className="font-mono font-semibold text-[#17243A]">
                              {unitRow.average_waste_per_attendee !== null
                                ? `${unitRow.average_waste_per_attendee} ${unitRow.unit}`
                                : "—"}
                            </span>
                          </div>
                        </div>

                        <div className="mt-3">
                          <div className="mb-1 flex items-center justify-between text-[10px] font-mono text-[#64748B]">
                            <span>Consumed {Math.max(0, 100 - wasteNum).toFixed(1)}%</span>
                            <span>Leftover {wasteNum.toFixed(1)}%</span>
                          </div>
                          <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                            <div
                              className="bg-[#356AE6]"
                              style={{
                                width: `${Math.max(0, Math.min(100, 100 - wasteNum))}%`,
                              }}
                              title={`Consumed: ${(100 - wasteNum).toFixed(1)}%`}
                            />
                            <div
                              className="bg-[#EF4444]"
                              style={{
                                width: `${Math.max(0, Math.min(100, wasteNum))}%`,
                              }}
                              title={`Leftover: ${wasteNum}%`}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-[#E2E8F0] pt-3 text-xs">
                        <span className="text-[#64748B]">Leftover / Waste %</span>
                        <span
                          className={`font-mono text-sm font-bold ${
                            wasteNum > 15
                              ? "text-red-600"
                              : wasteNum > 5
                                ? "text-[#F0A44B]"
                                : "text-emerald-600"
                          }`}
                        >
                          {unitRow.waste_percentage}%
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Quick Management Access Cards */}
          <section aria-label="Management Quick Links">
            <h2 className="font-sans text-base font-bold text-[#17243A]">
              Master Data &amp; Management Portals
            </h2>
            <div className="mt-3 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              <Link
                href="/admin/students"
                className="group flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs transition hover:border-[#356AE6] hover:shadow-sm"
              >
                <div>
                  <h3 className="font-sans text-sm font-bold text-[#17243A] group-hover:text-[#356AE6]">
                    Student Roster
                  </h3>
                  <p className="mt-1 text-xs text-[#64748B]">
                    Manage hostel students, RFID card bindings &amp; meal enrollment.
                  </p>
                </div>
                <span className="mt-4 inline-flex items-center text-xs font-semibold text-[#356AE6]">
                  Open Directory &rarr;
                </span>
              </Link>

              <Link
                href="/admin/staff"
                className="group flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs transition hover:border-[#356AE6] hover:shadow-sm"
              >
                <div>
                  <h3 className="font-sans text-sm font-bold text-[#17243A] group-hover:text-[#356AE6]">
                    Staff &amp; Admins
                  </h3>
                  <p className="mt-1 text-xs text-[#64748B]">
                    Provision kitchen operations credentials, manage roles, and review accounts.
                  </p>
                </div>
                <span className="mt-4 inline-flex items-center text-xs font-semibold text-[#356AE6]">
                  Manage Accounts &rarr;
                </span>
              </Link>

              <Link
                href="/admin/menu"
                className="group flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs transition hover:border-[#356AE6] hover:shadow-sm"
              >
                <div>
                  <h3 className="font-sans text-sm font-bold text-[#17243A] group-hover:text-[#356AE6]">
                    Menu Catalog
                  </h3>
                  <p className="mt-1 text-xs text-[#64748B]">
                    Curate dishes, assign dietary categories, and set active dish availability.
                  </p>
                </div>
                <span className="mt-4 inline-flex items-center text-xs font-semibold text-[#356AE6]">
                  Curate Menu &rarr;
                </span>
              </Link>

              <Link
                href="/admin/meals"
                className="group flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs transition hover:border-[#356AE6] hover:shadow-sm"
              >
                <div>
                  <h3 className="font-sans text-sm font-bold text-[#17243A] group-hover:text-[#356AE6]">
                    Meal Sessions
                  </h3>
                  <p className="mt-1 text-xs text-[#64748B]">
                    Schedule daily breakfast, lunch, and dinner services and link menu items.
                  </p>
                </div>
                <span className="mt-4 inline-flex items-center text-xs font-semibold text-[#356AE6]">
                  View Calendar &rarr;
                </span>
              </Link>
            </div>
          </section>

          {/* Recent Administrative Activity Feeds */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
                <h3 className="font-sans text-sm font-bold text-[#17243A]">
                  Recent Meal Sessions
                </h3>
                <Link
                  href="/admin/meals"
                  className="text-xs font-semibold text-[#356AE6] hover:underline"
                >
                  All &rarr;
                </Link>
              </div>
              {data.recentMeals.length === 0 ? (
                <p className="mt-3 text-xs text-[#64748B]">No meal sessions recorded.</p>
              ) : (
                <ul className="mt-3 divide-y divide-[#E2E8F0] text-xs">
                  {data.recentMeals.map((m) => (
                    <li key={m.id} className="flex items-center justify-between py-2.5">
                      <span className="font-mono font-semibold text-[#17243A]">
                        {m.session_date}
                      </span>
                      <span className="font-medium capitalize text-[#64748B]">
                        {m.meal_type}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
                <h3 className="font-sans text-sm font-bold text-[#17243A]">
                  Recent Verified Swipes
                </h3>
                <span className="font-mono text-[10px] font-semibold text-[#356AE6]">
                  RFID Stream
                </span>
              </div>
              {data.recentAttendance.length === 0 ? (
                <p className="mt-3 text-xs text-[#64748B]">No attendance activity yet.</p>
              ) : (
                <ul className="mt-3 divide-y divide-[#E2E8F0] text-xs">
                  {data.recentAttendance.map((a) => (
                    <li key={a.id} className="py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold text-[#17243A]">
                          {a.student.name}
                        </span>
                        <span className="font-mono text-[10px] font-semibold uppercase text-[#356AE6]">
                          {a.source}
                        </span>
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] text-[#64748B]">
                        {a.student.student_code} · {a.session.session_date} ({a.session.meal_type})
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
                <h3 className="font-sans text-sm font-bold text-[#17243A]">
                  Recent Kitchen Logs
                </h3>
                <span className="font-mono text-[10px] text-[#64748B]">Waste Tracking</span>
              </div>
              {data.recentProduction.length === 0 ? (
                <p className="mt-3 text-xs text-[#64748B]">No production entries logged.</p>
              ) : (
                <ul className="mt-3 divide-y divide-[#E2E8F0] text-xs">
                  {data.recentProduction.map((p) => (
                    <li key={p.id} className="py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold text-[#17243A]">
                          {p.menu_item.name}
                        </span>
                        <span className="font-mono text-[11px] font-bold text-red-600">
                          {p.waste_percentage}% waste
                        </span>
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] text-[#64748B]">
                        {p.session.session_date} ({p.session.meal_type}) · {p.prepared_quantity} {p.unit}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      ) : null}
    </AdminShell>
  );
}
