"use client";

import { useCallback, useEffect, useState } from "react";
import { useMessAuth } from "@/components/mess/MessAuthContext";
import { MessShell } from "@/components/mess/MessShell";
import { ApiError } from "@/lib/api-client";
import { messClient } from "@/lib/mess-client";
import { validateProductionQuantities } from "@/lib/mess-ops";
import type {
  FoodProductionRecord,
  MealSessionRecord,
  MealType,
  SessionMenuItemRecord,
  WasteReportSummary,
} from "@/lib/types";

export default function MessProductionPage() {
  const { user, loading: authLoading } = useMessAuth();

  const [sessions, setSessions] = useState<MealSessionRecord[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(null);
  const [scheduledDishes, setScheduledDishes] = useState<SessionMenuItemRecord[]>([]);
  const [productionRows, setProductionRows] = useState<FoodProductionRecord[]>([]);
  const [wasteSummary, setWasteSummary] = useState<WasteReportSummary | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  // Dedicated Waste Report tab state
  const [activeTab, setActiveTab] = useState<"production" | "waste-report">("production");
  const [reportDateFrom, setReportDateFrom] = useState("");
  const [reportDateTo, setReportDateTo] = useState("");
  const [reportMealType, setReportMealType] = useState<MealType | "">("");
  const [reportData, setReportData] = useState<WasteReportSummary | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  // Form modal for Create / Edit production
  const [modalTarget, setModalTarget] = useState<{
    mode: "create" | "edit";
    sessionMenuItemId: number;
    productionId?: number;
    dishName: string;
  } | null>(null);
  const [preparedInput, setPreparedInput] = useState("");
  const [leftoverInput, setLeftoverInput] = useState("0");
  const [unitInput, setUnitInput] = useState<"kg" | "liters" | "portions">("kg");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadSessionDetails = useCallback(async (sessionId: number) => {
    setLoading(true);
    setError(null);
    try {
      const [menuRes, prodRes, wasteRes] = await Promise.all([
        messClient.getSessionMenu(sessionId),
        messClient.listProduction({ session_id: sessionId, page_size: 50 }),
        messClient.getWasteReport(),
      ]);
      setScheduledDishes(menuRes);
      setProductionRows(prodRes.items);
      setWasteSummary(wasteRes);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load production data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading || !user) return;
    let active = true;
    void Promise.resolve().then(async () => {
      try {
        const res = await messClient.listMeals({ page: 1, page_size: 30 });
        if (!active) return;
        setSessions(res.items);
        if (res.items.length > 0) {
          setSelectedSessionId(res.items[0].id);
          void loadSessionDetails(res.items[0].id);
        } else {
          setLoading(false);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof ApiError ? err.message : "Failed to load meal sessions.");
          setLoading(false);
        }
      }
    });
    return () => {
      active = false;
    };
  }, [authLoading, loadSessionDetails, user]);

  const handleSessionChange = (id: number) => {
    setSelectedSessionId(id);
    void loadSessionDetails(id);
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!modalTarget || submitting) return;

    const check = validateProductionQuantities(preparedInput, leftoverInput);
    if (!check.valid) {
      setFormError(check.error);
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      if (modalTarget.mode === "create") {
        await messClient.recordProduction({
          session_menu_item_id: modalTarget.sessionMenuItemId,
          prepared_quantity: check.prepared,
          leftover_quantity: check.leftover,
          unit: unitInput,
        });
        setBanner(`Recorded production for ${modalTarget.dishName}.`);
      } else if (modalTarget.productionId) {
        await messClient.updateProduction(modalTarget.productionId, {
          prepared_quantity: check.prepared,
          leftover_quantity: check.leftover,
          unit: unitInput,
        });
        setBanner(`Updated production for ${modalTarget.dishName}.`);
      }
      setModalTarget(null);
      if (selectedSessionId) {
        await loadSessionDetails(selectedSessionId);
      }
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : "Failed to save production record."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const loadWasteReport = useCallback(async () => {
    setReportLoading(true);
    setReportError(null);
    try {
      const res = await messClient.getWasteReport({
        date_from: reportDateFrom || undefined,
        date_to: reportDateTo || undefined,
        meal_type: reportMealType || undefined,
      });
      setReportData(res);
    } catch (err) {
      setReportError(
        err instanceof ApiError ? err.message : "Failed to load waste report."
      );
    } finally {
      setReportLoading(false);
    }
  }, [reportDateFrom, reportDateTo, reportMealType]);

  useEffect(() => {
    if (authLoading || !user || activeTab !== "waste-report") return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadWasteReport();
    });
    return () => {
      active = false;
    };
  }, [activeTab, authLoading, loadWasteReport, user]);

  const handleExportWasteCsv = () => {
    if (!reportData) return;
    const escapeCsv = (val: string | number | null | undefined) => {
      const s = val === null || val === undefined ? "" : String(val);
      return `"${s.replace(/"/g, '""')}"`;
    };
    const lines: string[] = [];
    lines.push("Section,Meal/Dish,Category,Unit,Prepared Qty,Est. Consumed Qty (Derived),Leftover Qty,Waste %,Attendance Count,Waste Per Attendee");
    for (const u of reportData.by_unit) {
      lines.push(
        [
          "Unit Summary",
          u.unit.toUpperCase(),
          "",
          u.unit,
          u.prepared_quantity,
          u.estimated_consumed_quantity,
          u.leftover_quantity,
          u.waste_percentage,
          u.total_session_attendance,
          u.average_waste_per_attendee ?? "",
        ]
          .map(escapeCsv)
          .join(",")
      );
    }
    for (const m of reportData.by_meal ?? []) {
      lines.push(
        [
          "Meal Breakdown",
          m.meal_type,
          "",
          m.unit,
          m.prepared_quantity,
          m.estimated_consumed_quantity,
          m.leftover_quantity,
          m.waste_percentage,
          m.attendance_count,
          m.waste_per_attendee ?? "",
        ]
          .map(escapeCsv)
          .join(",")
      );
    }
    for (const d of reportData.by_dish ?? []) {
      lines.push(
        [
          "Dish Breakdown",
          d.menu_item_name,
          d.category,
          d.unit,
          d.prepared_quantity,
          d.estimated_consumed_quantity,
          d.leftover_quantity,
          d.waste_percentage,
          d.attendance_count ?? "",
          d.waste_per_attendee ?? "",
        ]
          .map(escapeCsv)
          .join(",")
      );
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `messiq-waste-report${reportDateFrom ? `-${reportDateFrom}` : ""}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const prodBySmi = new Map(productionRows.map((p) => [p.session_menu_item_id, p]));

  return (
    <MessShell
      title="Food Production & Leftovers"
      subtitle="Record prepared and leftover quantities per scheduled dish (units kept strictly separate)"
    >
      <div className="space-y-5">
        {/* Mode Tabs: Production Log vs Dedicated Waste Report */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F1D8C2] pb-3">
          <div className="flex gap-2" role="tablist" aria-label="Production and Waste Report Views">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "production"}
              onClick={() => setActiveTab("production")}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${activeTab === "production"
                ? "bg-[#FF6A00] text-white shadow-xs"
                : "border border-[#F1D8C2] bg-white text-[#735C4E] hover:bg-[#FFF0E3]/60"
                }`}
            >
              Daily Production Log
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "waste-report"}
              onClick={() => setActiveTab("waste-report")}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${activeTab === "waste-report"
                ? "bg-[#FF6A00] text-white shadow-xs"
                : "border border-[#F1D8C2] bg-white text-[#735C4E] hover:bg-[#FFF0E3]/60"
                }`}
            >
              Waste Report
            </button>
          </div>
          {activeTab === "waste-report" && reportData && reportData.total_records > 0 && (
            <button
              type="button"
              onClick={handleExportWasteCsv}
              className="rounded-lg border border-[#F1D8C2] bg-white px-3.5 py-2 text-xs font-semibold text-[#2A0E00] shadow-xs transition hover:bg-[#FFF0E3]/60"
            >
              Export CSV
            </button>
          )}
        </div>

        {activeTab === "waste-report" ? (
          <div className="space-y-5" role="tabpanel" aria-label="Dedicated Waste Report">
            {/* Filters */}
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#F1D8C2] bg-white p-4 shadow-xs sm:grid-cols-4 sm:items-end">
              <div>
                <label htmlFor="wr-from" className="block text-xs font-semibold text-[#735C4E]">
                  From Date
                </label>
                <input
                  id="wr-from"
                  type="date"
                  value={reportDateFrom}
                  onChange={(e) => setReportDateFrom(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 font-mono text-xs text-[#2A0E00] outline-none focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-white"
                />
              </div>
              <div>
                <label htmlFor="wr-to" className="block text-xs font-semibold text-[#735C4E]">
                  To Date
                </label>
                <input
                  id="wr-to"
                  type="date"
                  value={reportDateTo}
                  onChange={(e) => setReportDateTo(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 font-mono text-xs text-[#2A0E00] outline-none focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-white"
                />
              </div>
              <div>
                <label htmlFor="wr-meal" className="block text-xs font-semibold text-[#735C4E]">
                  Meal Type
                </label>
                <select
                  id="wr-meal"
                  value={reportMealType}
                  onChange={(e) => setReportMealType(e.target.value as MealType | "")}
                  className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 text-xs text-[#2A0E00] outline-none focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-white"
                >
                  <option value="">All Meals</option>
                  <option value="breakfast">Breakfast</option>
                  <option value="lunch">Lunch</option>
                  <option value="dinner">Dinner</option>
                </select>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setReportDateFrom("");
                    setReportDateTo("");
                    setReportMealType("");
                  }}
                  className="w-full rounded-lg border border-[#F1D8C2] bg-white px-3 py-2 text-xs font-semibold text-[#735C4E] hover:bg-[#FFF0E3]/60"
                >
                  Reset Filters
                </button>
              </div>
            </div>

            {reportLoading ? (
              <div className="rounded-xl border border-[#F1D8C2] bg-white p-6 text-sm text-[#735C4E]">
                Loading waste report...
              </div>
            ) : reportError ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
                <p className="font-semibold">{reportError}</p>
                <button
                  type="button"
                  onClick={() => void loadWasteReport()}
                  className="mt-3 rounded-lg bg-[#FF6A00] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#E85E00]"
                >
                  Retry
                </button>
              </div>
            ) : !reportData || reportData.total_records === 0 ? (
              <div className="rounded-xl border border-[#F1D8C2] bg-white p-8 text-center text-sm text-[#735C4E]">
                No production or waste records match the selected filters.
              </div>
            ) : (
              <>
                <p className="text-xs text-[#735C4E]">
                  <strong>Note:</strong> Estimated consumed quantity is derived as{" "}
                  <code className="font-mono text-[#2A0E00]">prepared - leftover</code> (not directly measured). Units (kg, liters, portions) are kept strictly separate.
                </p>

                {/* Unit-Separated Summaries */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  {reportData.by_unit.map((u) => (
                    <div key={u.unit} className="rounded-xl border border-[#F1D8C2] bg-white p-4.5 shadow-xs">
                      <div className="flex items-center justify-between">
                        <p className="font-mono text-xs font-bold text-[#A63A00] uppercase">
                          {u.unit} Summary
                        </p>
                        <span className="font-mono text-[11px] font-bold text-amber-700">
                          {u.waste_percentage}% waste
                        </span>
                      </div>
                      <div className="mt-2 space-y-1 font-mono text-xs text-[#735C4E]">
                        <p>
                          Prepared: <strong className="text-[#2A0E00]">{u.prepared_quantity} {u.unit}</strong>
                        </p>
                        <p>
                          Est. Consumed: <strong className="text-[#A63A00]">{u.estimated_consumed_quantity} {u.unit}</strong>
                        </p>
                        <p>
                          Leftover: <strong className="text-[#2A0E00]">{u.leftover_quantity} {u.unit}</strong>
                        </p>
                        <p className="border-t border-[#F1D8C2] pt-1 text-[11px]">
                          Attendance: {u.total_session_attendance} · Avg Waste/Attendee:{" "}
                          <strong className="text-[#2A0E00]">
                            {u.average_waste_per_attendee !== null
                              ? `${u.average_waste_per_attendee} ${u.unit}`
                              : "—"}
                          </strong>
                        </p>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Meal-Wise Breakdown */}
                <section className="overflow-hidden rounded-xl border border-[#F1D8C2] bg-white shadow-xs">
                  <div className="border-b border-[#F1D8C2] bg-[#FFF0E3] px-4 py-3">
                    <h2 className="text-sm font-bold text-[#2A0E00]">
                      Meal-Wise Waste &amp; Per-Attendee Breakdown
                    </h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-[#F1D8C2] text-left text-xs">
                      <thead className="bg-[#FFF0E3] font-semibold text-[#735C4E] uppercase">
                        <tr>
                          <th className="px-4 py-2.5">Meal Type</th>
                          <th className="px-4 py-2.5">Unit</th>
                          <th className="px-4 py-2.5 text-right">Attendance</th>
                          <th className="px-4 py-2.5 text-right">Prepared</th>
                          <th className="px-4 py-2.5 text-right">Est. Consumed</th>
                          <th className="px-4 py-2.5 text-right">Leftover</th>
                          <th className="px-4 py-2.5 text-right">Waste %</th>
                          <th className="px-4 py-2.5 text-right">Waste / Attendee</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1D8C2]">
                        {(reportData.by_meal ?? []).map((m) => (
                          <tr key={`${m.meal_type}-${m.unit}`} className="hover:bg-[#FFF0E3]/60">
                            <td className="px-4 py-2.5 font-semibold capitalize text-[#2A0E00]">
                              {m.meal_type}
                            </td>
                            <td className="px-4 py-2.5 font-mono uppercase text-[#735C4E]">{m.unit}</td>
                            <td className="px-4 py-2.5 text-right font-mono text-[#2A0E00]">
                              {m.attendance_count}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-[#2A0E00]">
                              {m.prepared_quantity} {m.unit}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono font-semibold text-[#A63A00]">
                              {m.estimated_consumed_quantity} {m.unit}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-[#2A0E00]">
                              {m.leftover_quantity} {m.unit}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono font-semibold text-amber-700">
                              {m.waste_percentage}%
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono font-semibold text-[#2A0E00]">
                              {m.waste_per_attendee !== null
                                ? `${m.waste_per_attendee} ${m.unit}`
                                : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* Dish-Wise Breakdown */}
                <section className="overflow-hidden rounded-xl border border-[#F1D8C2] bg-white shadow-xs">
                  <div className="border-b border-[#F1D8C2] bg-[#FFF0E3] px-4 py-3">
                    <h2 className="text-sm font-bold text-[#2A0E00]">
                      Dish-Wise Waste Breakdown
                    </h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-[#F1D8C2] text-left text-xs">
                      <thead className="bg-[#FFF0E3] font-semibold text-[#735C4E] uppercase">
                        <tr>
                          <th className="px-4 py-2.5">Dish</th>
                          <th className="px-4 py-2.5">Unit</th>
                          <th className="px-4 py-2.5 text-right">Attendance</th>
                          <th className="px-4 py-2.5 text-right">Prepared</th>
                          <th className="px-4 py-2.5 text-right">Est. Consumed</th>
                          <th className="px-4 py-2.5 text-right">Leftover</th>
                          <th className="px-4 py-2.5 text-right">Waste %</th>
                          <th className="px-4 py-2.5 text-right">Waste / Attendee</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1D8C2]">
                        {(reportData.by_dish ?? []).map((d) => (
                          <tr key={`${d.menu_item_id}-${d.unit}`} className="hover:bg-[#FFF0E3]/60">
                            <td className="px-4 py-2.5">
                              <p className="font-semibold text-[#2A0E00]">{d.menu_item_name}</p>
                              <p className="font-mono text-[10px] text-[#735C4E]">{d.category}</p>
                            </td>
                            <td className="px-4 py-2.5 font-mono uppercase text-[#735C4E]">{d.unit}</td>
                            <td className="px-4 py-2.5 text-right font-mono text-[#2A0E00]">
                              {d.attendance_count ?? 0}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-[#2A0E00]">
                              {d.prepared_quantity} {d.unit}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono font-semibold text-[#A63A00]">
                              {d.estimated_consumed_quantity} {d.unit}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-[#2A0E00]">
                              {d.leftover_quantity} {d.unit}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono font-semibold text-amber-700">
                              {d.waste_percentage}%
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono font-semibold text-[#2A0E00]">
                              {d.waste_per_attendee !== null && d.waste_per_attendee !== undefined
                                ? `${d.waste_per_attendee} ${d.unit}`
                                : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </>
            )}
          </div>
        ) : (
          <>
            {banner && (
              <div className="flex items-center justify-between rounded-xl border border-[#F1D8C2] bg-[#FFF0E3] px-4 py-3 text-sm text-[#A63A00]">
                <span>{banner}</span>
                <button type="button" onClick={() => setBanner(null)} className="text-xs font-semibold underline">
                  Dismiss
                </button>
              </div>
            )}

            <div className="flex flex-col gap-3 rounded-xl border border-[#F1D8C2] bg-white p-4 shadow-xs sm:flex-row sm:items-end">
              <div className="flex-1">
                <label htmlFor="prod-session" className="block text-xs font-semibold text-[#735C4E]">
                  Meal Session
                </label>
                <select
                  id="prod-session"
                  value={selectedSessionId ?? ""}
                  onChange={(e) => handleSessionChange(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 text-sm text-[#2A0E00] outline-none focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-white"
                >
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.session_date} · {s.meal_type}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Unit-Separated Cumulative Summary */}
            {wasteSummary && wasteSummary.by_unit.length > 0 && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {wasteSummary.by_unit.map((u) => (
                  <div key={u.unit} className="rounded-xl border border-[#F1D8C2] bg-white p-4.5 shadow-xs">
                    <p className="font-mono text-xs font-bold text-[#A63A00] uppercase">
                      {u.unit} Summary
                    </p>
                    <p className="mt-1.5 text-xs text-[#735C4E]">
                      Prepared: <strong className="font-mono text-[#2A0E00]">{u.prepared_quantity} {u.unit}</strong> ·
                      Leftover: <strong className="font-mono text-[#2A0E00]">{u.leftover_quantity} {u.unit}</strong>
                    </p>
                    <p className="mt-1 text-xs text-[#735C4E]">
                      Est. Consumed:{" "}
                      <strong className="font-mono text-[#A63A00]">
                        {u.estimated_consumed_quantity} {u.unit}
                      </strong>{" "}
                      · Waste: <strong className="font-mono text-amber-700">{u.waste_percentage}%</strong>
                    </p>
                  </div>
                ))}
              </div>
            )}

            {/* Scheduled Dishes Table */}
            <div className="overflow-hidden rounded-xl border border-[#F1D8C2] bg-white shadow-xs">
              {loading ? (
                <div className="p-6 text-sm text-[#735C4E]">Loading scheduled dishes...</div>
              ) : error ? (
                <div className="p-6 text-sm text-rose-700">{error}</div>
              ) : scheduledDishes.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#735C4E]">
                  No dishes scheduled for this meal session.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-[#F1D8C2] text-left text-sm">
                    <thead className="bg-[#FFF0E3] text-xs font-semibold text-[#735C4E] uppercase">
                      <tr>
                        <th className="px-4 py-3">Dish</th>
                        <th className="px-4 py-3">Prepared</th>
                        <th className="px-4 py-3">Leftover</th>
                        <th className="px-4 py-3">Est. Consumed</th>
                        <th className="px-4 py-3">Waste %</th>
                        <th className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1D8C2]">
                      {scheduledDishes.map((smi) => {
                        const prod = prodBySmi.get(smi.id);
                        return (
                          <tr key={smi.id} className="hover:bg-[#FFF0E3]/60">
                            <td className="px-4 py-3">
                              <p className="font-medium text-[#2A0E00]">{smi.menu_item.name}</p>
                              <p className="font-mono text-xs text-[#735C4E]">{smi.menu_item.category}</p>
                            </td>
                            <td className="px-4 py-3 font-mono text-xs text-[#2A0E00]">
                              {prod ? `${prod.prepared_quantity} ${prod.unit}` : "—"}
                            </td>
                            <td className="px-4 py-3 font-mono text-xs text-[#2A0E00]">
                              {prod ? `${prod.leftover_quantity} ${prod.unit}` : "—"}
                            </td>
                            <td className="px-4 py-3 font-mono text-xs font-semibold text-[#A63A00]">
                              {prod ? `${prod.estimated_consumed_quantity} ${prod.unit}` : "—"}
                            </td>
                            <td className="px-4 py-3 font-mono text-xs font-semibold text-amber-700">
                              {prod ? `${prod.waste_percentage}%` : "—"}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setFormError(null);
                                  if (prod) {
                                    setModalTarget({
                                      mode: "edit",
                                      sessionMenuItemId: smi.id,
                                      productionId: prod.id,
                                      dishName: smi.menu_item.name,
                                    });
                                    setPreparedInput(prod.prepared_quantity);
                                    setLeftoverInput(prod.leftover_quantity);
                                    setUnitInput(prod.unit);
                                  } else {
                                    setModalTarget({
                                      mode: "create",
                                      sessionMenuItemId: smi.id,
                                      dishName: smi.menu_item.name,
                                    });
                                    setPreparedInput("");
                                    setLeftoverInput("0");
                                    setUnitInput("kg");
                                  }
                                }}
                                className="rounded-md border border-[#F1D8C2] bg-white px-2.5 py-1 text-xs font-medium text-[#2A0E00] hover:bg-[#FFF0E3]/60"
                              >
                                {prod ? "Edit" : "Record"}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {modalTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2A0E00]/40 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-xl border border-[#F1D8C2] bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-[#2A0E00]">
              {modalTarget.mode === "create" ? "Record Production" : "Edit Production"}
            </h2>
            <p className="mt-0.5 text-xs text-[#735C4E]">{modalTarget.dishName}</p>
            <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
              {formError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">
                  {formError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#735C4E]">Prepared Qty *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={preparedInput}
                    onChange={(e) => setPreparedInput(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 font-mono text-sm text-[#2A0E00] outline-none focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#735C4E]">Leftover Qty *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={leftoverInput}
                    onChange={(e) => setLeftoverInput(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 font-mono text-sm text-[#2A0E00] outline-none focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#735C4E]">Unit *</label>
                <select
                  value={unitInput}
                  onChange={(e) => setUnitInput(e.target.value as "kg" | "liters" | "portions")}
                  className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 text-sm text-[#2A0E00] outline-none focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-white"
                >
                  <option value="kg">kg</option>
                  <option value="liters">liters</option>
                  <option value="portions">portions</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalTarget(null)}
                  className="rounded-lg border border-[#F1D8C2] px-4 py-2 text-xs font-medium text-[#735C4E] hover:bg-[#FFF0E3]/60"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-[#FF6A00] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#E85E00] disabled:opacity-50"
                >
                  {submitting ? "Saving..." : "Save Production"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </MessShell>
  );
}
