"use client";

import { useCallback, useEffect, useState } from "react";
import { useMessAuth } from "@/components/mess/MessAuthContext";
import { MessShell } from "@/components/mess/MessShell";
import { ApiError } from "@/lib/api-client";
import { messClient } from "@/lib/mess-client";
import { compareRecommendedVsActual } from "@/lib/mess-ops";
import type {
  MealSessionRecord,
  RecommendationDetailRecord,
  RecommendationGenerateResult,
} from "@/lib/types";

const PAGE_SIZE = 20;

export default function MessRecommendationsPage() {
  const { user, loading: authLoading } = useMessAuth();

  const [sessions, setSessions] = useState<MealSessionRecord[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string>("");
  const [bufferPct, setBufferPct] = useState("10.00");
  const [generating, setGenerating] = useState(false);
  const [generateResult, setGenerateResult] =
    useState<RecommendationGenerateResult | null>(null);
  const [generateError, setGenerateError] = useState<string | null>(null);

  const [savedItems, setSavedItems] = useState<RecommendationDetailRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadRecommendations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await messClient.listRecommendations({
        page,
        page_size: PAGE_SIZE,
      });
      setSavedItems(res.items);
      setTotal(res.total);
      setTotalPages(Math.max(1, res.total_pages));
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load recommendations."
      );
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    if (authLoading || !user) return;
    let active = true;
    void Promise.resolve().then(async () => {
      if (!active) return;
      void loadRecommendations();
      try {
        const sessRes = await messClient.listMeals({ page: 1, page_size: 30 });
        if (active) {
          setSessions(sessRes.items);
          if (sessRes.items.length > 0 && !selectedSessionId) {
            setSelectedSessionId(String(sessRes.items[0].id));
          }
        }
      } catch {
        // Non-fatal
      }
    });
    return () => {
      active = false;
    };
  }, [authLoading, loadRecommendations, selectedSessionId, user]);

  const handleGenerate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedSessionId || generating) return;
    const bufferNum = Number(bufferPct);
    if (!Number.isFinite(bufferNum) || bufferNum < 0 || bufferNum > 100) {
      setGenerateError("Buffer percentage must be between 0 and 100.");
      return;
    }

    setGenerating(true);
    setGenerateError(null);
    try {
      const result = await messClient.generateRecommendations(
        Number(selectedSessionId),
        bufferNum
      );
      setGenerateResult(result);
      await loadRecommendations();
    } catch (err) {
      setGenerateError(
        err instanceof ApiError ? err.message : "Failed to generate recommendations."
      );
    } finally {
      setGenerating(false);
    }
  };

  return (
    <MessShell
      title="Preparation Recommendations"
      subtitle="Explainable historical-data dish preparation quantities and safety buffers"
    >
      <div className="space-y-6">
        {/* Generate Form */}
        <section className="rounded-xl border border-[#F1D8C2] bg-white p-5 shadow-xs">
          <h2 className="font-bold text-lg text-[#2A0E00]">
            Generate Session Recommendations
          </h2>
          <p className="mt-0.5 text-xs text-[#735C4E]">
            Uses historical attendance and dish consumption for comparable weekdays and meal types.
            Dishes without sufficient history are clearly flagged.
          </p>

          <form
            onSubmit={(e) => void handleGenerate(e)}
            className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
          >
            <div className="flex-1">
              <label htmlFor="rec-session" className="block text-xs font-medium text-[#735C4E]">
                Target Meal Session
              </label>
              <select
                id="rec-session"
                value={selectedSessionId}
                onChange={(e) => setSelectedSessionId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 text-sm text-[#2A0E00] focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-[#FFF8F2] focus:outline-none"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.session_date} · {s.meal_type}
                  </option>
                ))}
              </select>
            </div>
            <div className="w-full sm:w-40">
              <label htmlFor="rec-buffer" className="block text-xs font-medium text-[#735C4E]">
                Safety Buffer %
              </label>
              <input
                id="rec-buffer"
                type="number"
                step="0.5"
                min="0"
                max="100"
                value={bufferPct}
                onChange={(e) => setBufferPct(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 font-mono text-sm text-[#2A0E00] focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-[#FFF8F2] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={generating || !selectedSessionId}
              className="rounded-xl bg-[#FF6A00] px-4 py-2 text-sm font-semibold text-[#2A0E00] shadow-xs transition hover:bg-[#E85E00] disabled:opacity-50"
            >
              {generating ? "Generating..." : "Generate Recommendations"}
            </button>
          </form>

          {generateError && (
            <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-700">
              {generateError}
            </div>
          )}

          {generateResult && (
            <div className="mt-4 rounded-xl border border-[#FFB36B] bg-[#FFE2C2]/65 p-4">
              <p className="text-xs font-semibold text-[#A63A00]">
                {generateResult.session_date} ({generateResult.meal_type}) — Generated:{" "}
                {generateResult.generated_count} · Updated: {generateResult.updated_count} ·
                Insufficient History: {generateResult.insufficient_history_count}
              </p>
              <ul className="mt-2 divide-y divide-[#FDC3AD] text-xs">
                {generateResult.items.map((item) => (
                  <li key={item.session_menu_item_id} className="py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#2A0E00]">{item.menu_item_name}</span>
                      {item.status === "insufficient_history" ? (
                        <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-800">
                          Insufficient historical data
                        </span>
                      ) : (
                        <span className="font-mono font-semibold text-[#A63A00]">
                          {item.recommended_quantity} {item.unit} (+{item.buffer_percentage}%)
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#735C4E]">{item.historical_basis}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Saved Recommendations Table */}
        <section className="overflow-hidden rounded-xl border border-[#F1D8C2] bg-white shadow-xs">
          <div className="border-b border-[#F1D8C2] px-5 py-3.5">
            <h2 className="font-bold text-base text-[#2A0E00]">
              Saved Preparation Recommendations
            </h2>
          </div>

          {loading ? (
            <div className="p-6 text-sm text-[#735C4E]">Loading saved recommendations...</div>
          ) : error ? (
            <div className="p-6 text-sm text-amber-700">{error}</div>
          ) : savedItems.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#735C4E]">
              No saved recommendations yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#F1D8C2] text-left text-sm">
                <thead className="bg-[#FFF8F2] text-xs font-semibold text-[#735C4E] uppercase">
                  <tr>
                    <th className="px-4 py-3">Session</th>
                    <th className="px-4 py-3">Dish</th>
                    <th className="px-4 py-3">Suggested Qty</th>
                    <th className="px-4 py-3">Actual Prepared</th>
                    <th className="px-4 py-3">Variance</th>
                    <th className="px-4 py-3">Buffer</th>
                    <th className="px-4 py-3">Historical Basis</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1D8C2]">
                  {savedItems.map((rec) => {
                    const comp = compareRecommendedVsActual(
                      rec.recommended_quantity,
                      rec.unit,
                      rec.actual_prepared_quantity,
                      rec.actual_unit
                    );
                    const statusTextClass =
                      comp.statusLabel === "On target"
                        ? "text-emerald-700"
                        : comp.statusLabel === "Above recommendation"
                          ? "text-amber-700"
                          : comp.statusLabel === "Below recommendation"
                            ? "text-sky-700"
                            : "text-[#735C4E]";
                    return (
                      <tr key={rec.id} className="hover:bg-[#FFF8F2] transition-colors">
                        <td className="px-4 py-3 font-mono text-xs text-[#735C4E]">
                          {rec.session_date} ({rec.meal_type})
                        </td>
                        <td className="px-4 py-3 font-semibold text-[#2A0E00]">
                          {rec.menu_item_name}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-[#A63A00]">
                          {rec.recommended_quantity} {rec.unit}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-[#2A0E00]">
                          {comp.hasActual ? (
                            comp.actualDisplay
                          ) : (
                            <span className="text-[#735C4E] italic">Not recorded</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="flex flex-col gap-1">
                            {comp.unitMatches && (
                              <span className="font-mono font-semibold text-[#2A0E00]">
                                {comp.differenceDisplay}
                              </span>
                            )}
                            <span
                              className={`text-[11px] font-medium ${statusTextClass}`}
                            >
                              {comp.statusLabel}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-[#735C4E]">
                          {rec.buffer_percentage}%
                        </td>
                        <td className="max-w-md px-4 py-3 text-xs text-[#735C4E]">
                          {rec.historical_basis}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-[#F1D8C2] bg-[#FFF8F2] px-4 py-3 text-xs text-[#735C4E]">
            <span>
              Showing {savedItems.length} of {total} recommendations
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
        </section>
      </div>
    </MessShell>
  );
}
