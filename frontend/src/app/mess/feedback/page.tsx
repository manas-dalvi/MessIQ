"use client";

import { useCallback, useEffect, useState } from "react";
import { useMessAuth } from "@/components/mess/MessAuthContext";
import { MessShell } from "@/components/mess/MessShell";
import { ApiError } from "@/lib/api-client";
import { messClient } from "@/lib/mess-client";
import type {
  FeedbackDetailRecord,
  FeedbackSummary,
  MenuItemRecord,
} from "@/lib/types";

const PAGE_SIZE = 15;

export default function MessFeedbackPage() {
  const { user, loading: authLoading } = useMessAuth();

  const [items, setItems] = useState<FeedbackDetailRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [summary, setSummary] = useState<FeedbackSummary | null>(null);
  const [dishes, setDishes] = useState<MenuItemRecord[]>([]);

  const [dateFilter, setDateFilter] = useState("");
  const [dishFilter, setDishFilter] = useState("");
  const [ratingFilter, setRatingFilter] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadFeedback = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [listRes, sumRes] = await Promise.all([
        messClient.listFeedback({
          session_date: dateFilter || undefined,
          menu_item_id: dishFilter ? Number(dishFilter) : undefined,
          rating: ratingFilter ? Number(ratingFilter) : undefined,
          page,
          page_size: PAGE_SIZE,
        }),
        messClient.getFeedbackSummary(),
      ]);
      setItems(listRes.items);
      setTotal(listRes.total);
      setTotalPages(Math.max(1, listRes.total_pages));
      setSummary(sumRes);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load feedback.");
    } finally {
      setLoading(false);
    }
  }, [dateFilter, dishFilter, page, ratingFilter]);

  useEffect(() => {
    if (authLoading || !user) return;
    let active = true;
    void Promise.resolve().then(async () => {
      if (!active) return;
      void loadFeedback();
      try {
        const dishRes = await messClient.listMenuItems({ page_size: 100 });
        if (active) setDishes(dishRes.items);
      } catch {
        // Non-fatal
      }
    });
    return () => {
      active = false;
    };
  }, [authLoading, loadFeedback, user]);

  return (
    <MessShell
      title="Student Feedback"
      subtitle="Dish ratings, rating distribution, and student comments across meal sessions"
    >
      <div className="space-y-5">
        {summary && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="rounded-xl border border-[#F1D8C2] bg-white p-5 shadow-xs lg:col-span-4">
              <p className="text-xs font-semibold text-[#735C4E] uppercase tracking-wider">Average Rating</p>
              <p className="mt-2 font-mono text-3xl font-bold text-[#2A0E00]">
                {summary.average_rating
                  ? `${Number(summary.average_rating).toFixed(2)} / 5`
                  : "—"}
              </p>
              <p className="mt-1 text-xs text-[#735C4E]">
                {summary.total_responses} responses · {summary.unique_students_responded} students
              </p>
            </div>
            <div className="rounded-xl border border-[#F1D8C2] bg-white p-5 shadow-xs lg:col-span-8">
              <p className="text-xs font-semibold text-[#735C4E] uppercase tracking-wider">
                Rating Distribution
              </p>
              <div className="mt-3 space-y-2">
                {(summary.rating_distribution ?? []).map((b) => (
                  <div key={b.rating} className="flex items-center gap-3 text-xs">
                    <span className="w-10 font-mono font-bold text-[#2A0E00]">{b.rating} ★</span>
                    <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[#FFF8F2]">
                      <div
                        className="h-full bg-[#FF6A00]"
                        style={{ width: `${Math.min(100, Number(b.percentage))}%` }}
                      />
                    </div>
                    <span className="w-24 text-right font-mono text-[#735C4E]">
                      {b.count} ({b.percentage}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-col gap-3 rounded-xl border border-[#F1D8C2] bg-white p-4 shadow-xs sm:flex-row sm:items-end">
          <div className="w-full sm:w-44">
            <label htmlFor="fb-date" className="block text-xs font-medium text-[#735C4E]">
              Session Date
            </label>
            <input
              id="fb-date"
              type="date"
              value={dateFilter}
              onChange={(e) => {
                setDateFilter(e.target.value);
                setPage(1);
              }}
              className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 font-mono text-sm text-[#2A0E00] focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-[#FFF8F2] focus:outline-none"
            />
          </div>
          <div className="flex-1">
            <label htmlFor="fb-dish" className="block text-xs font-medium text-[#735C4E]">
              Dish
            </label>
            <select
              id="fb-dish"
              value={dishFilter}
              onChange={(e) => {
                setDishFilter(e.target.value);
                setPage(1);
              }}
              className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 text-sm text-[#2A0E00] focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-[#FFF8F2] focus:outline-none"
            >
              <option value="">All Dishes</option>
              {dishes.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div className="w-full sm:w-36">
            <label htmlFor="fb-rating" className="block text-xs font-medium text-[#735C4E]">
              Rating
            </label>
            <select
              id="fb-rating"
              value={ratingFilter}
              onChange={(e) => {
                setRatingFilter(e.target.value);
                setPage(1);
              }}
              className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 text-sm text-[#2A0E00] focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-[#FFF8F2] focus:outline-none"
            >
              <option value="">All Ratings</option>
              {[5, 4, 3, 2, 1].map((r) => (
                <option key={r} value={r}>
                  {r} Stars
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={() => {
              setDateFilter("");
              setDishFilter("");
              setRatingFilter("");
              setPage(1);
            }}
            className="rounded-lg border border-[#F1D8C2] bg-white px-4 py-2 text-sm font-medium text-[#2A0E00] hover:bg-[#FFF8F2]"
          >
            Clear Filters
          </button>
        </div>

        <div className="overflow-hidden rounded-xl border border-[#F1D8C2] bg-white shadow-xs">
          {loading ? (
            <div className="p-6 text-sm text-[#735C4E]">Loading feedback...</div>
          ) : error ? (
            <div className="p-6 text-sm text-amber-700">
              <p>{error}</p>
              <button
                type="button"
                onClick={() => void loadFeedback()}
                className="mt-3 rounded-lg bg-[#FF6A00] px-3 py-1.5 text-xs font-semibold text-[#2A0E00] hover:bg-[#E85E00]"
              >
                Retry
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#735C4E]">
              No feedback entries match your filters.
            </div>
          ) : (
            <div className="divide-y divide-[#F1D8C2]">
              {items.map((fb) => (
                <div key={fb.id} className="p-4 hover:bg-[#FFF8F2] transition-colors">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-[#2A0E00]">{fb.menu_item.name}</span>
                      <span className="ml-2 font-mono text-xs text-[#735C4E]">
                        {fb.session.session_date} ({fb.session.meal_type})
                      </span>
                    </div>
                    <span className="rounded-full border border-[#FFB36B] bg-[#FFE2C2]/65 px-2.5 py-0.5 font-mono text-xs font-semibold text-[#A63A00]">
                      {fb.rating} / 5
                    </span>
                  </div>
                  {fb.comment && (
                    <p className="mt-2 text-sm text-[#2A0E00]">&ldquo;{fb.comment}&rdquo;</p>
                  )}
                  <p className="mt-1.5 font-mono text-[11px] text-[#735C4E]">
                    {fb.student.student_code} · {fb.student.department} (Yr {fb.student.year})
                  </p>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between border-t border-[#F1D8C2] bg-[#FFF8F2] px-4 py-3 text-xs text-[#735C4E]">
            <span>
              Showing {items.length} of {total} responses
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
      </div>
    </MessShell>
  );
}
