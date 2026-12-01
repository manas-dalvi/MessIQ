"use client";

import { useCallback, useEffect, useState } from "react";
import { useMessAuth } from "@/components/mess/MessAuthContext";
import { MessShell } from "@/components/mess/MessShell";
import { ApiError } from "@/lib/api-client";
import { messClient } from "@/lib/mess-client";
import type { MealSessionRecord, MealType, SessionMenuItemRecord } from "@/lib/types";

const PAGE_SIZE = 15;

export default function MessMealsPage() {
  const { user, loading: authLoading } = useMessAuth();
  const [sessions, setSessions] = useState<MealSessionRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);

  const [dateFilter, setDateFilter] = useState("");
  const [mealTypeFilter, setMealTypeFilter] = useState<"" | MealType>("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedSession, setSelectedSession] = useState<MealSessionRecord | null>(null);
  const [menuItems, setMenuItems] = useState<SessionMenuItemRecord[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await messClient.listMeals({
        session_date: dateFilter || undefined,
        meal_type: mealTypeFilter || undefined,
        page,
        page_size: PAGE_SIZE,
      });
      setSessions(res.items);
      setTotal(res.total);
      setTotalPages(Math.max(1, res.total_pages));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load meal sessions.");
    } finally {
      setLoading(false);
    }
  }, [dateFilter, mealTypeFilter, page]);

  useEffect(() => {
    if (authLoading || !user) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadSessions();
    });
    return () => {
      active = false;
    };
  }, [authLoading, loadSessions, user]);

  const handleSelectSession = async (session: MealSessionRecord) => {
    setSelectedSession(session);
    setMenuLoading(true);
    try {
      const rows = await messClient.getSessionMenu(session.id);
      setMenuItems(rows);
    } catch {
      setMenuItems([]);
    } finally {
      setMenuLoading(false);
    }
  };

  return (
    <MessShell
      title="Meal Sessions"
      subtitle="View scheduled breakfast, lunch, and dinner sessions and assigned dishes"
    >
      <div className="space-y-5">
        <div className="flex flex-col gap-3 rounded-xl border border-[#F1D8C2] bg-white p-4 shadow-xs sm:flex-row sm:items-end">
          <div className="w-full sm:w-48">
            <label htmlFor="mess-meal-date" className="block text-xs font-medium text-[#735C4E]">
              Session Date
            </label>
            <input
              id="mess-meal-date"
              type="date"
              value={dateFilter}
              onChange={(e) => {
                setDateFilter(e.target.value);
                setPage(1);
              }}
              className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 font-mono text-sm text-[#2A0E00] focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-[#FFF8F2] focus:outline-none"
            />
          </div>
          <div className="w-full sm:w-48">
            <label htmlFor="mess-meal-type" className="block text-xs font-medium text-[#735C4E]">
              Meal Type
            </label>
            <select
              id="mess-meal-type"
              value={mealTypeFilter}
              onChange={(e) => {
                setMealTypeFilter(e.target.value as "" | MealType);
                setPage(1);
              }}
              className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 text-sm text-[#2A0E00] focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-[#FFF8F2] focus:outline-none"
            >
              <option value="">All Meals</option>
              <option value="breakfast">Breakfast</option>
              <option value="lunch">Lunch</option>
              <option value="dinner">Dinner</option>
            </select>
          </div>
          <button
            type="button"
            onClick={() => {
              setDateFilter("");
              setMealTypeFilter("");
              setPage(1);
            }}
            className="rounded-lg border border-[#F1D8C2] bg-white px-4 py-2 text-sm font-medium text-[#2A0E00] hover:bg-[#FFF8F2]"
          >
            Clear Filters
          </button>
        </div>

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="overflow-hidden rounded-xl border border-[#F1D8C2] bg-white shadow-xs xl:col-span-7">
            {loading ? (
              <div className="p-6 text-sm text-[#735C4E]">Loading meal sessions...</div>
            ) : error ? (
              <div className="p-6 text-sm text-amber-700">
                <p>{error}</p>
                <button
                  type="button"
                  onClick={() => void loadSessions()}
                  className="mt-3 rounded-lg bg-[#FF6A00] px-3 py-1.5 text-xs font-semibold text-[#2A0E00] hover:bg-[#E85E00]"
                >
                  Retry
                </button>
              </div>
            ) : sessions.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#735C4E]">
                No meal sessions match your filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-[#F1D8C2] text-left text-sm">
                  <thead className="bg-[#FFF8F2] text-xs font-semibold text-[#735C4E] uppercase">
                    <tr>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Meal</th>
                      <th className="px-4 py-3">Window</th>
                      <th className="px-4 py-3 text-right">Menu</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1D8C2]">
                    {sessions.map((s) => (
                      <tr
                        key={s.id}
                        className={selectedSession?.id === s.id ? "bg-[#FFE2C2]/70" : "hover:bg-[#FFF8F2] transition-colors"}
                      >
                        <td className="px-4 py-3 font-mono text-xs font-bold text-[#2A0E00]">{s.session_date}</td>
                        <td className="px-4 py-3 capitalize font-medium text-[#2A0E00]">{s.meal_type}</td>
                        <td className="px-4 py-3 font-mono text-xs text-[#735C4E]">
                          {s.start_time && s.end_time
                            ? `${s.start_time.slice(0, 5)} – ${s.end_time.slice(0, 5)}`
                            : "—"}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => void handleSelectSession(s)}
                            className="rounded-lg border border-[#FFB36B] bg-[#FFE2C2]/65 px-2.5 py-1 text-xs font-semibold text-[#A63A00] hover:bg-[#FFE2C2] transition-colors"
                          >
                            View Menu
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex items-center justify-between border-t border-[#F1D8C2] bg-[#FFF8F2] px-4 py-3 text-xs text-[#735C4E]">
              <span>
                Showing {sessions.length} of {total} sessions
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-[#F1D8C2] bg-white px-3 py-1 font-medium disabled:opacity-50 hover:bg-[#FFF8F2]"
                >
                  Previous
                </button>
                <span className="font-mono text-[#735C4E]">
                  Page {page} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages || loading}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded-lg border border-[#F1D8C2] bg-white px-3 py-1 font-medium disabled:opacity-50 hover:bg-[#FFF8F2]"
                >
                  Next
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[#F1D8C2] bg-white p-5 shadow-xs xl:col-span-5">
            {!selectedSession ? (
              <p className="py-10 text-center text-xs text-[#735C4E]">
                Select &ldquo;View Menu&rdquo; on any session to inspect its assigned dishes.
              </p>
            ) : (
              <div>
                <p className="font-mono text-xs text-[#A63A00] uppercase font-semibold">
                  {selectedSession.session_date} · {selectedSession.meal_type}
                </p>
                <h2 className="mt-1 font-bold text-lg text-[#2A0E00]">
                  Assigned Menu Items
                </h2>
                {selectedSession.notes && (
                  <p className="mt-1 text-xs text-[#735C4E]">{selectedSession.notes}</p>
                )}

                {menuLoading ? (
                  <p className="mt-4 text-xs text-[#735C4E]">Loading menu...</p>
                ) : menuItems.length === 0 ? (
                  <p className="mt-4 text-xs text-[#735C4E]">No dishes assigned.</p>
                ) : (
                  <ul className="mt-4 divide-y divide-[#F1D8C2] rounded-xl border border-[#F1D8C2] overflow-hidden">
                    {menuItems.map((entry) => (
                      <li key={entry.id} className="flex items-center justify-between px-3 py-2.5 text-sm bg-white">
                        <span className="font-semibold text-[#2A0E00]">{entry.menu_item.name}</span>
                        <span className="rounded-md bg-[#FFF8F2] px-2 py-0.5 font-mono text-xs text-[#735C4E]">
                          {entry.menu_item.category}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </MessShell>
  );
}
