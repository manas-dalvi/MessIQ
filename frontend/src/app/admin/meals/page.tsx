"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAdminAuth } from "@/components/admin/AdminAuthContext";
import { AdminShell } from "@/components/admin/AdminShell";
import { apiClient, ApiError } from "@/lib/api-client";
import {
  buildCreateMealSessionPayload,
  buildSessionMenuAssignItems,
  buildUpdateMealSessionPayload,
  emptyMealSessionForm,
  mealSessionToFormValues,
  validateMealSessionForm,
  type MealSessionFormErrors,
  type MealSessionFormValues,
} from "@/lib/menu-meals";
import type {
  MealSessionRecord,
  MealType,
  MenuItemRecord,
  SessionMenuItemRecord,
} from "@/lib/types";

const PAGE_SIZE = 15;

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default function AdminMealsPage() {
  const { user, loading: authLoading } = useAdminAuth();

  // Sessions directory state
  const [sessions, setSessions] = useState<MealSessionRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [dateFilter, setDateFilter] = useState("");
  const [mealTypeFilter, setMealTypeFilter] = useState<"" | MealType>("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  // Selected session & scheduled menu state
  const [selectedSession, setSelectedSession] = useState<MealSessionRecord | null>(null);
  const [sessionMenu, setSessionMenu] = useState<SessionMenuItemRecord[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [menuError, setMenuError] = useState<string | null>(null);

  // Active menu catalog for scheduling
  const [activeDishes, setActiveDishes] = useState<MenuItemRecord[]>([]);
  const [selectedAssignIds, setSelectedAssignIds] = useState<number[]>([]);
  const [assignSubmitting, setAssignSubmitting] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [removingItemId, setRemovingItemId] = useState<number | null>(null);

  // Create / Edit session modal state
  const [formMode, setFormMode] = useState<"create" | "edit" | null>(null);
  const [editingSession, setEditingSession] = useState<MealSessionRecord | null>(null);
  const [formValues, setFormValues] = useState<MealSessionFormValues>(
    emptyMealSessionForm()
  );
  const [formErrors, setFormErrors] = useState<MealSessionFormErrors>({});
  const [createDishIds, setCreateDishIds] = useState<number[]>([]);
  const [formSubmitError, setFormSubmitError] = useState<string | null>(null);
  const [formSubmitting, setFormSubmitting] = useState(false);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiClient.listMealSessions({
        session_date: dateFilter || undefined,
        meal_type: mealTypeFilter || undefined,
        page,
        page_size: PAGE_SIZE,
      });
      setSessions(response.items);
      setTotal(response.total);
      setTotalPages(Math.max(1, response.total_pages));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load meal sessions.");
    } finally {
      setLoading(false);
    }
  }, [dateFilter, mealTypeFilter, page]);

  const loadActiveDishes = useCallback(async () => {
    try {
      const response = await apiClient.listMenuItems({
        is_active: "true",
        page: 1,
        page_size: 100,
      });
      setActiveDishes(response.items);
    } catch {
      // Non-fatal; schedule panel surfaces errors when assigning
    }
  }, []);

  const loadSessionMenu = useCallback(async (sessionId: number) => {
    setMenuLoading(true);
    setMenuError(null);
    setAssignError(null);
    try {
      const rows = await apiClient.getSessionMenu(sessionId);
      setSessionMenu(rows);
      setSelectedAssignIds([]);
    } catch (err) {
      setMenuError(
        err instanceof ApiError ? err.message : "Failed to load scheduled menu."
      );
    } finally {
      setMenuLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading || user?.role !== "admin") {
      return;
    }
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        void loadSessions();
        void loadActiveDishes();
      }
    });
    return () => {
      active = false;
    };
  }, [authLoading, loadActiveDishes, loadSessions, user?.role]);

  const handleSelectSession = (session: MealSessionRecord) => {
    setSelectedSession(session);
    void loadSessionMenu(session.id);
  };

  const handleClearFilters = () => {
    setDateFilter("");
    setMealTypeFilter("");
    setPage(1);
  };

  const openCreateModal = () => {
    setFormMode("create");
    setEditingSession(null);
    setFormValues(emptyMealSessionForm(dateFilter || getTodayIso()));
    setFormErrors({});
    setCreateDishIds([]);
    setFormSubmitError(null);
  };

  const openEditModal = (session: MealSessionRecord) => {
    setFormMode("edit");
    setEditingSession(session);
    setFormValues(mealSessionToFormValues(session));
    setFormErrors({});
    setCreateDishIds([]);
    setFormSubmitError(null);
  };

  const closeFormModal = () => {
    if (formSubmitting) return;
    setFormMode(null);
    setEditingSession(null);
    setFormErrors({});
    setCreateDishIds([]);
    setFormSubmitError(null);
  };

  const toggleCreateDish = (dishId: number) => {
    setCreateDishIds((prev) =>
      prev.includes(dishId) ? prev.filter((id) => id !== dishId) : [...prev, dishId]
    );
  };

  const toggleAssignDish = (dishId: number) => {
    setSelectedAssignIds((prev) =>
      prev.includes(dishId) ? prev.filter((id) => id !== dishId) : [...prev, dishId]
    );
  };

  const handleFormSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (formSubmitting || !formMode) return;

    const validationErrors = validateMealSessionForm(formValues);
    if (Object.keys(validationErrors).length > 0) {
      setFormErrors(validationErrors);
      return;
    }

    setFormErrors({});
    setFormSubmitError(null);

    if (formMode === "edit" && editingSession) {
      const updatePayload = buildUpdateMealSessionPayload(editingSession, formValues);
      if (!updatePayload) {
        setFormSubmitError("No changes detected.");
        return;
      }

      setFormSubmitting(true);
      try {
        const updated = await apiClient.updateMealSession(
          editingSession.id,
          updatePayload
        );
        setFormMode(null);
        setEditingSession(null);
        if (selectedSession?.id === updated.id) {
          setSelectedSession(updated);
        }
        setBanner({
          type: "success",
          text: `Updated ${updated.meal_type} session on ${updated.session_date}.`,
        });
        await loadSessions();
      } catch (err) {
        setFormSubmitError(
          err instanceof ApiError ? err.message : "Failed to update meal session."
        );
      } finally {
        setFormSubmitting(false);
      }
      return;
    }

    if (formMode === "create") {
      setFormSubmitting(true);
      try {
        const created = await apiClient.createMealSession(
          buildCreateMealSessionPayload(formValues)
        );
        const assignItems = buildSessionMenuAssignItems(createDishIds, []);
        if (assignItems.length > 0) {
          await apiClient.assignSessionMenu(created.id, assignItems);
        }
        setFormMode(null);
        setCreateDishIds([]);
        setSelectedSession(created);
        setBanner({
          type: "success",
          text: `Scheduled ${created.meal_type} session on ${created.session_date}${
            assignItems.length > 0
              ? ` with ${assignItems.length} dish(es).`
              : "."
          }`,
        });
        await loadSessions();
        await loadSessionMenu(created.id);
      } catch (err) {
        setFormSubmitError(
          err instanceof ApiError ? err.message : "Failed to schedule meal session."
        );
      } finally {
        setFormSubmitting(false);
      }
    }
  };

  const handleAssignDishes = async () => {
    if (!selectedSession || assignSubmitting) return;
    const existingIds = sessionMenu.map((entry) => entry.menu_item_id);
    const maxOrder = sessionMenu.reduce(
      (max, entry) => Math.max(max, entry.display_order),
      -1
    );
    const assignItems = buildSessionMenuAssignItems(
      selectedAssignIds,
      existingIds,
      maxOrder + 1
    );

    if (assignItems.length === 0) {
      setAssignError("Select at least one unassigned active dish.");
      return;
    }

    setAssignSubmitting(true);
    setAssignError(null);
    try {
      await apiClient.assignSessionMenu(selectedSession.id, assignItems);
      setBanner({
        type: "success",
        text: `Assigned ${assignItems.length} dish(es) to ${selectedSession.meal_type} on ${selectedSession.session_date}.`,
      });
      await loadSessionMenu(selectedSession.id);
    } catch (err) {
      setAssignError(
        err instanceof ApiError ? err.message : "Failed to assign dishes."
      );
    } finally {
      setAssignSubmitting(false);
    }
  };

  const handleRemoveDish = async (menuItemId: number, dishName: string) => {
    if (!selectedSession || removingItemId !== null) return;

    setRemovingItemId(menuItemId);
    setAssignError(null);
    try {
      await apiClient.removeSessionMenuItem(selectedSession.id, menuItemId);
      setBanner({
        type: "success",
        text: `Removed "${dishName}" from ${selectedSession.meal_type} on ${selectedSession.session_date}.`,
      });
      await loadSessionMenu(selectedSession.id);
    } catch (err) {
      setAssignError(
        err instanceof ApiError ? err.message : "Failed to remove scheduled dish."
      );
    } finally {
      setRemovingItemId(null);
    }
  };

  const assignedIdSet = new Set(sessionMenu.map((entry) => entry.menu_item_id));
  const assignableDishes = activeDishes.filter((dish) => !assignedIdSet.has(dish.id));
  const hasActiveFilters = Boolean(dateFilter || mealTypeFilter);

  return (
    <AdminShell
      title="Meal Sessions"
      subtitle="Schedule breakfast, lunch, and dinner sessions and assign active menu items"
    >
      <div className="space-y-5">
        {/* Top Action Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-600">
            Showing <span className="font-mono font-semibold text-[#17243A]">{total}</span>{" "}
            {hasActiveFilters ? "matching" : "scheduled"} meal sessions
          </p>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/admin/menu"
              className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-[#17243A] transition hover:bg-slate-50"
            >
              Manage Dishes &rarr;
            </Link>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center justify-center rounded-lg bg-[#356AE6] px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-[#2B55BA]"
            >
              + Schedule Meal Session
            </button>
          </div>
        </div>

        {/* Feedback Banner */}
        {banner && (
          <div
            role="status"
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
              banner.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-rose-200 bg-rose-50 text-rose-800"
            }`}
          >
            <span>{banner.text}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-xs font-medium underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Filter Bar */}
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-end">
          <div className="w-full sm:w-48">
            <label
              htmlFor="meal-date-filter"
              className="block text-xs font-semibold text-slate-600"
            >
              Session Date
            </label>
            <input
              id="meal-date-filter"
              type="date"
              value={dateFilter}
              onChange={(e) => {
                setDateFilter(e.target.value);
                setPage(1);
              }}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm text-[#17243A] outline-none focus:border-[#356AE6] focus:bg-white"
            />
          </div>

          <div className="w-full sm:w-48">
            <label
              htmlFor="meal-type-filter"
              className="block text-xs font-semibold text-slate-600"
            >
              Meal Type
            </label>
            <select
              id="meal-type-filter"
              value={mealTypeFilter}
              onChange={(e) => {
                setMealTypeFilter(e.target.value as "" | MealType);
                setPage(1);
              }}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-[#17243A] outline-none focus:border-[#356AE6] focus:bg-white"
            >
              <option value="">All Meals</option>
              <option value="breakfast">Breakfast</option>
              <option value="lunch">Lunch</option>
              <option value="dinner">Dinner</option>
            </select>
          </div>

          <button
            type="button"
            onClick={handleClearFilters}
            disabled={!hasActiveFilters}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Clear Filters
          </button>
        </div>

        {/* Two-Column Sessions & Schedule Panel */}
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Sessions List */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs xl:col-span-7">
            {loading ? (
              <div className="divide-y divide-slate-100 p-4" aria-label="Loading sessions">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="flex animate-pulse items-center justify-between gap-4 py-3.5"
                  >
                    <div className="h-4 w-40 rounded bg-slate-200" />
                    <div className="h-6 w-24 rounded bg-slate-100" />
                  </div>
                ))}
              </div>
            ) : error ? (
              <div className="p-6 text-sm text-rose-700">
                <p className="font-semibold">Error loading meal sessions</p>
                <p className="mt-1">{error}</p>
                <button
                  type="button"
                  onClick={() => void loadSessions()}
                  className="mt-3 rounded-lg bg-[#356AE6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2B55BA]"
                >
                  Retry
                </button>
              </div>
            ) : sessions.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-medium text-[#17243A]">
                  No meal sessions found for the selected filters.
                </p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleClearFilters}
                    className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-medium text-[#17243A] hover:bg-slate-100"
                  >
                    Clear Filters
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="hidden overflow-x-auto md:block">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                      <tr>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Meal</th>
                        <th className="px-4 py-3">Window</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sessions.map((session) => {
                        const isSelected = selectedSession?.id === session.id;
                        return (
                          <tr
                            key={session.id}
                            className={
                              isSelected ? "bg-blue-50/80 font-medium" : "hover:bg-slate-50/70"
                            }
                          >
                            <td className="px-4 py-3 font-mono text-xs font-semibold text-[#17243A]">
                              {session.session_date}
                            </td>
                            <td className="px-4 py-3 text-xs font-medium capitalize text-[#17243A]">
                              {session.meal_type}
                            </td>
                            <td className="px-4 py-3 font-mono text-xs text-slate-500">
                              {session.start_time && session.end_time
                                ? `${session.start_time.slice(0, 5)} – ${session.end_time.slice(0, 5)}`
                                : "—"}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleSelectSession(session)}
                                  className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-[#356AE6] hover:bg-blue-100"
                                >
                                  Manage Menu
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditModal(session)}
                                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                >
                                  Edit
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="divide-y divide-slate-100 md:hidden">
                  {sessions.map((session) => (
                    <div key={session.id} className="space-y-2 p-4">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-semibold text-[#17243A]">
                          {session.session_date}
                        </span>
                        <span className="text-xs font-medium capitalize text-slate-600">
                          {session.meal_type}
                        </span>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleSelectSession(session)}
                          className="flex-1 rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-[#356AE6]"
                        >
                          Manage Menu
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(session)}
                          className="flex-1 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#17243A]"
                        >
                          Edit
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {/* Pagination */}
            <div className="flex flex-col items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500 sm:flex-row">
              <span>
                Showing <span className="font-mono font-semibold text-[#17243A]">{sessions.length}</span>{" "}
                of <span className="font-mono font-semibold text-[#17243A]">{total}</span> sessions
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-md border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 disabled:opacity-50 hover:bg-slate-50"
                >
                  Previous
                </button>
                <span className="font-mono font-medium text-[#17243A]">
                  Page {page} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages || loading}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded-md border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 disabled:opacity-50 hover:bg-slate-50"
                >
                  Next
                </button>
              </div>
            </div>
          </div>

          {/* Selected Session Menu Panel */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs xl:col-span-5">
            {!selectedSession ? (
              <div className="py-12 text-center">
                <h2 className="text-lg font-bold text-[#17243A]">
                  Session Menu Schedule
                </h2>
                <p className="mt-2 text-xs text-slate-500">
                  Select &ldquo;Manage Menu&rdquo; on any meal session to inspect or update its
                  scheduled dishes.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="border-b border-slate-200 pb-3">
                  <p className="font-mono text-xs uppercase tracking-wider text-[#356AE6] font-semibold">
                    {selectedSession.session_date} · {selectedSession.meal_type}
                  </p>
                  <h2 className="mt-0.5 text-lg font-bold text-[#17243A]">
                    Scheduled Dishes
                  </h2>
                  {selectedSession.notes && (
                    <p className="mt-1 text-xs text-slate-500">{selectedSession.notes}</p>
                  )}
                </div>

                {assignError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
                  >
                    {assignError}
                  </div>
                )}

                {menuLoading ? (
                  <p className="text-xs text-slate-500">Loading scheduled dishes...</p>
                ) : menuError ? (
                  <p className="text-xs text-rose-700">{menuError}</p>
                ) : sessionMenu.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No dishes assigned to this session yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                    {sessionMenu.map((entry) => (
                      <li
                        key={entry.id}
                        className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm"
                      >
                        <div>
                          <p className="font-medium text-[#17243A]">
                            {entry.menu_item.name}
                          </p>
                          <p className="font-mono text-[11px] text-slate-500">
                            {entry.menu_item.category}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={removingItemId === entry.menu_item_id}
                          onClick={() =>
                            void handleRemoveDish(entry.menu_item_id, entry.menu_item.name)
                          }
                          className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                        >
                          {removingItemId === entry.menu_item_id ? "Removing..." : "Remove"}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                {/* Assign Active Dishes */}
                <div className="border-t border-slate-200 pt-4">
                  <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                    Assign Active Dishes
                  </h3>
                  {assignableDishes.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-500">
                      All active dishes are already assigned to this session.
                    </p>
                  ) : (
                    <>
                      <div className="mt-2 max-h-48 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                        {assignableDishes.map((dish) => (
                          <label
                            key={dish.id}
                            className="flex cursor-pointer items-center justify-between gap-2 rounded px-2 py-1 text-xs hover:bg-white"
                          >
                            <span className="flex items-center gap-2 text-[#17243A]">
                              <input
                                type="checkbox"
                                checked={selectedAssignIds.includes(dish.id)}
                                onChange={() => toggleAssignDish(dish.id)}
                                className="h-3.5 w-3.5 accent-[#356AE6]"
                              />
                              <span>{dish.name}</span>
                            </span>
                            <span className="font-mono text-[11px] text-slate-500">
                              {dish.category}
                            </span>
                          </label>
                        ))}
                      </div>
                      <button
                        type="button"
                        disabled={assignSubmitting || selectedAssignIds.length === 0}
                        onClick={() => void handleAssignDishes()}
                        className="mt-3 w-full rounded-lg bg-[#356AE6] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#2B55BA] disabled:opacity-50"
                      >
                        {assignSubmitting
                          ? "Assigning..."
                          : `Assign Selected (${selectedAssignIds.length})`}
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Create / Edit Meal Session Modal */}
      {formMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="meal-modal-title"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <h2
                  id="meal-modal-title"
                  className="text-lg font-bold text-[#17243A]"
                >
                  {formMode === "create"
                    ? "Schedule Meal Session"
                    : "Edit Meal Session"}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {formMode === "create"
                    ? "Create a breakfast, lunch, or dinner session and optionally assign active dishes."
                    : `Editing ${editingSession?.meal_type} on ${editingSession?.session_date}`}
                </p>
              </div>
              <button
                type="button"
                onClick={closeFormModal}
                disabled={formSubmitting}
                className="rounded-md border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50"
              >
                Close
              </button>
            </div>

            <form onSubmit={(e) => void handleFormSubmit(e)} className="mt-4 space-y-4">
              {formSubmitError && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
                >
                  {formSubmitError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="meal-form-date"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Session Date *
                  </label>
                  <input
                    id="meal-form-date"
                    type="date"
                    required
                    value={formValues.session_date}
                    onChange={(e) =>
                      setFormValues((v) => ({ ...v, session_date: e.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm text-[#17243A] outline-none focus:border-[#356AE6] focus:bg-white"
                  />
                  {formErrors.session_date && (
                    <p className="mt-1 text-xs text-rose-600">{formErrors.session_date}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="meal-form-type"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Meal Type *
                  </label>
                  <select
                    id="meal-form-type"
                    value={formValues.meal_type}
                    onChange={(e) =>
                      setFormValues((v) => ({
                        ...v,
                        meal_type: e.target.value as MealType,
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-[#17243A] outline-none focus:border-[#356AE6] focus:bg-white"
                  >
                    <option value="breakfast">Breakfast</option>
                    <option value="lunch">Lunch</option>
                    <option value="dinner">Dinner</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="meal-form-start"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Start Time
                  </label>
                  <input
                    id="meal-form-start"
                    type="time"
                    value={formValues.start_time}
                    onChange={(e) =>
                      setFormValues((v) => ({ ...v, start_time: e.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm text-[#17243A] outline-none focus:border-[#356AE6] focus:bg-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor="meal-form-end"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    End Time
                  </label>
                  <input
                    id="meal-form-end"
                    type="time"
                    value={formValues.end_time}
                    onChange={(e) =>
                      setFormValues((v) => ({ ...v, end_time: e.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm text-[#17243A] outline-none focus:border-[#356AE6] focus:bg-white"
                  />
                  {formErrors.end_time && (
                    <p className="mt-1 text-xs text-rose-600">{formErrors.end_time}</p>
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="meal-form-notes"
                  className="block text-xs font-semibold text-slate-600"
                >
                  Notes
                </label>
                <input
                  id="meal-form-notes"
                  type="text"
                  value={formValues.notes}
                  onChange={(e) =>
                    setFormValues((v) => ({ ...v, notes: e.target.value }))
                  }
                  placeholder="Optional session notes"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-[#17243A] outline-none focus:border-[#356AE6] focus:bg-white"
                />
              </div>

              {formMode === "create" && activeDishes.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-slate-600">
                    Assign Active Dishes ({createDishIds.length} selected)
                  </p>
                  <div className="mt-1.5 max-h-36 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                    {activeDishes.map((dish) => (
                      <label
                        key={dish.id}
                        className="flex cursor-pointer items-center justify-between gap-2 rounded px-2 py-1 text-xs hover:bg-white"
                      >
                        <span className="flex items-center gap-2 text-[#17243A]">
                          <input
                            type="checkbox"
                            checked={createDishIds.includes(dish.id)}
                            onChange={() => toggleCreateDish(dish.id)}
                            className="h-3.5 w-3.5 accent-[#356AE6]"
                          />
                          <span>{dish.name}</span>
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">
                          {dish.category}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={closeFormModal}
                  disabled={formSubmitting}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting}
                  className="rounded-lg bg-[#356AE6] px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-[#2B55BA] disabled:opacity-60"
                >
                  {formSubmitting
                    ? formMode === "create"
                      ? "Scheduling..."
                      : "Saving..."
                    : formMode === "create"
                      ? "Schedule Session"
                      : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
