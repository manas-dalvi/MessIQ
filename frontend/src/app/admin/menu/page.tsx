"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAdminAuth } from "@/components/admin/AdminAuthContext";
import { AdminShell } from "@/components/admin/AdminShell";
import { apiClient, ApiError } from "@/lib/api-client";
import {
  buildCreateMenuItemPayload,
  buildUpdateMenuItemPayload,
  emptyMenuItemForm,
  menuItemToFormValues,
  validateMenuItemForm,
  type MenuItemFormErrors,
  type MenuItemFormValues,
} from "@/lib/menu-meals";
import type { MenuItemRecord } from "@/lib/types";

const PAGE_SIZE = 15;

export default function AdminMenuPage() {
  const { user, loading: authLoading } = useAdminAuth();
  const [items, setItems] = useState<MenuItemRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);

  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryInput, setCategoryInput] = useState("");
  const [categoryQuery, setCategoryQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  // Add / Edit modal state
  const [formMode, setFormMode] = useState<"create" | "edit" | null>(null);
  const [editingItem, setEditingItem] = useState<MenuItemRecord | null>(null);
  const [formValues, setFormValues] = useState<MenuItemFormValues>(emptyMenuItemForm());
  const [formErrors, setFormErrors] = useState<MenuItemFormErrors>({});
  const [formSubmitError, setFormSubmitError] = useState<string | null>(null);
  const [formSubmitting, setFormSubmitting] = useState(false);

  // Status confirmation modal state
  const [statusTarget, setStatusTarget] = useState<MenuItemRecord | null>(null);
  const [statusSubmitting, setStatusSubmitting] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const loadMenu = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiClient.listMenuItems({
        search: searchQuery || undefined,
        category: categoryQuery || undefined,
        is_active: statusFilter || undefined,
        page,
        page_size: PAGE_SIZE,
      });
      setItems(response.items);
      setTotal(response.total);
      setTotalPages(Math.max(1, response.total_pages));
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Failed to load menu catalog.");
      }
    } finally {
      setLoading(false);
    }
  }, [categoryQuery, page, searchQuery, statusFilter]);

  useEffect(() => {
    if (authLoading || user?.role !== "admin") {
      return;
    }
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        void loadMenu();
      }
    });
    return () => {
      active = false;
    };
  }, [authLoading, loadMenu, user?.role]);

  const hasActiveFilters = Boolean(searchQuery || categoryQuery || statusFilter);

  const handleFilterSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setPage(1);
    setSearchQuery(searchInput.trim());
    setCategoryQuery(categoryInput.trim());
  };

  const handleClearFilters = () => {
    setSearchInput("");
    setSearchQuery("");
    setCategoryInput("");
    setCategoryQuery("");
    setStatusFilter("");
    setPage(1);
  };

  const openCreateModal = () => {
    setFormMode("create");
    setEditingItem(null);
    setFormValues(emptyMenuItemForm());
    setFormErrors({});
    setFormSubmitError(null);
  };

  const openEditModal = (item: MenuItemRecord) => {
    setFormMode("edit");
    setEditingItem(item);
    setFormValues(menuItemToFormValues(item));
    setFormErrors({});
    setFormSubmitError(null);
  };

  const closeFormModal = () => {
    if (formSubmitting) return;
    setFormMode(null);
    setEditingItem(null);
    setFormValues(emptyMenuItemForm());
    setFormErrors({});
    setFormSubmitError(null);
  };

  const handleFormSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (formSubmitting || !formMode) return;

    const validationErrors = validateMenuItemForm(formValues);
    if (Object.keys(validationErrors).length > 0) {
      setFormErrors(validationErrors);
      return;
    }

    setFormErrors({});
    setFormSubmitError(null);

    if (formMode === "edit" && editingItem) {
      const updatePayload = buildUpdateMenuItemPayload(editingItem, formValues);
      if (!updatePayload) {
        setFormSubmitError("No changes detected.");
        return;
      }

      setFormSubmitting(true);
      try {
        const updated = await apiClient.updateMenuItem(editingItem.id, updatePayload);
        setFormMode(null);
        setEditingItem(null);
        setBanner({
          type: "success",
          text: `Updated dish "${updated.name}" (${updated.category}).`,
        });
        await loadMenu();
      } catch (err) {
        setFormSubmitError(
          err instanceof ApiError ? err.message : "Failed to update menu item."
        );
      } finally {
        setFormSubmitting(false);
      }
      return;
    }

    if (formMode === "create") {
      setFormSubmitting(true);
      try {
        const created = await apiClient.createMenuItem(
          buildCreateMenuItemPayload(formValues)
        );
        setFormMode(null);
        setFormValues(emptyMenuItemForm());
        setBanner({
          type: "success",
          text: `Added dish "${created.name}" (${created.category}).`,
        });
        await loadMenu();
      } catch (err) {
        setFormSubmitError(
          err instanceof ApiError ? err.message : "Failed to add menu item."
        );
      } finally {
        setFormSubmitting(false);
      }
    }
  };

  const openStatusModal = (item: MenuItemRecord) => {
    setStatusTarget(item);
    setStatusError(null);
  };

  const closeStatusModal = () => {
    if (statusSubmitting) return;
    setStatusTarget(null);
    setStatusError(null);
  };

  const handleConfirmStatusChange = async () => {
    if (!statusTarget || statusSubmitting) return;

    setStatusSubmitting(true);
    setStatusError(null);
    try {
      const updated = await apiClient.updateMenuItemStatus(
        statusTarget.id,
        !statusTarget.is_active
      );
      setStatusTarget(null);
      setBanner({
        type: "success",
        text: `"${updated.name}" is now ${updated.is_active ? "active" : "inactive"}.`,
      });
      await loadMenu();
    } catch (err) {
      setStatusError(
        err instanceof ApiError ? err.message : "Failed to update menu item status."
      );
    } finally {
      setStatusSubmitting(false);
    }
  };

  return (
    <AdminShell
      title="Menu Items"
      subtitle="Manage the master dish catalogue available for meal session scheduling"
    >
      <div className="space-y-5">
        {/* Top Action Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-600">
            Showing <span className="font-mono font-semibold text-[#17243A]">{total}</span>{" "}
            {hasActiveFilters ? "matching" : "cataloged"} dishes
          </p>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/admin/meals"
              className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-[#17243A] transition hover:bg-slate-50"
            >
              Schedule Meals &rarr;
            </Link>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center justify-center rounded-lg bg-[#356AE6] px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-[#2B55BA]"
            >
              + Add Dish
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
        <form
          onSubmit={handleFilterSubmit}
          className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs lg:flex-row lg:items-end"
        >
          <div className="flex-1">
            <label
              htmlFor="menu-search"
              className="block text-xs font-semibold text-slate-600"
            >
              Search
            </label>
            <input
              id="menu-search"
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by dish name..."
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-[#17243A] outline-none focus:border-[#356AE6] focus:bg-white"
            />
          </div>

          <div className="w-full lg:w-48">
            <label
              htmlFor="menu-category"
              className="block text-xs font-semibold text-slate-600"
            >
              Category
            </label>
            <input
              id="menu-category"
              type="text"
              value={categoryInput}
              onChange={(e) => setCategoryInput(e.target.value)}
              placeholder="e.g. main, staple, beverage"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-[#17243A] outline-none focus:border-[#356AE6] focus:bg-white"
            />
          </div>

          <div className="w-full lg:w-44">
            <label
              htmlFor="menu-status"
              className="block text-xs font-semibold text-slate-600"
            >
              Status
            </label>
            <select
              id="menu-status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-[#17243A] outline-none focus:border-[#356AE6] focus:bg-white"
            >
              <option value="">All Statuses</option>
              <option value="true">Active Only</option>
              <option value="false">Inactive Only</option>
            </select>
          </div>

          <div className="flex gap-2">
            <button
              type="submit"
              className="rounded-lg bg-[#356AE6] px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-[#2B55BA]"
            >
              Apply
            </button>
            <button
              type="button"
              onClick={handleClearFilters}
              disabled={!hasActiveFilters && !searchInput && !categoryInput}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Clear Filters
            </button>
          </div>
        </form>

        {/* Directory Container */}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          {loading ? (
            <div className="divide-y divide-slate-100 p-4" aria-label="Loading menu items">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="flex animate-pulse items-center justify-between gap-4 py-3.5"
                >
                  <div className="flex flex-1 items-center gap-4">
                    <div className="h-4 w-36 rounded bg-slate-200" />
                    <div className="h-4 w-20 rounded bg-slate-100" />
                    <div className="hidden h-4 w-52 rounded bg-slate-50 md:block" />
                  </div>
                  <div className="h-6 w-24 rounded bg-slate-100" />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="p-6 text-sm text-rose-700">
              <p className="font-semibold">Error loading menu catalog</p>
              <p className="mt-1">{error}</p>
              <button
                type="button"
                onClick={() => void loadMenu()}
                className="mt-3 rounded-lg bg-[#356AE6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2B55BA]"
              >
                Retry
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-[#17243A]">
                No menu items match your current filters.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Try adjusting your search query or clearing active filters.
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
              {/* Desktop Table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                    <tr>
                      <th className="px-4 py-3">Dish Name</th>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3">Description</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {items.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-medium text-[#17243A]">
                          {item.name}
                        </td>
                        <td className="px-4 py-3 capitalize text-xs font-medium text-slate-600">
                          {item.category}
                        </td>
                        <td className="max-w-md px-4 py-3 text-slate-600">
                          {item.description ?? (
                            <span className="text-slate-400">No description</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`text-xs font-semibold ${
                              item.is_active ? "text-emerald-700" : "text-slate-500"
                            }`}
                          >
                            {item.is_active ? "Active" : "Inactive"}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => openStatusModal(item)}
                              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                                item.is_active
                                  ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                  : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                              }`}
                            >
                              {item.is_active ? "Deactivate" : "Activate"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card Layout */}
              <div className="divide-y divide-slate-100 md:hidden">
                {items.map((item) => (
                  <div key={item.id} className="space-y-2.5 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-medium text-[#17243A]">{item.name}</p>
                        <p className="mt-0.5 text-xs font-medium capitalize text-slate-500">
                          {item.category}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-semibold ${
                          item.is_active ? "text-emerald-700" : "text-slate-500"
                        }`}
                      >
                        {item.is_active ? "Active" : "Inactive"}
                      </span>
                    </div>
                    {item.description && (
                      <p className="text-xs text-slate-600">{item.description}</p>
                    )}
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        className="flex-1 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#17243A]"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => openStatusModal(item)}
                        className={`flex-1 rounded-md border px-3 py-1.5 text-xs font-medium ${
                          item.is_active
                            ? "border-rose-200 bg-rose-50 text-rose-700"
                            : "border-emerald-200 bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {item.is_active ? "Deactivate" : "Activate"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* Pagination Footer */}
          <div className="flex flex-col items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500 sm:flex-row">
            <span>
              Showing <span className="font-mono font-semibold text-[#17243A]">{items.length}</span>{" "}
              of <span className="font-mono font-semibold text-[#17243A]">{total}</span> dishes
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-md border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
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
                className="rounded-md border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Add / Edit Dish Modal */}
      {formMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="menu-modal-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <h2
                  id="menu-modal-title"
                  className="text-lg font-bold text-[#17243A]"
                >
                  {formMode === "create" ? "Add Menu Item" : "Edit Menu Item"}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {formMode === "create"
                    ? "Register a new dish in the master menu catalog."
                    : `Editing "${editingItem?.name}"`}
                </p>
              </div>
              <button
                type="button"
                onClick={closeFormModal}
                disabled={formSubmitting}
                className="rounded-md border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50"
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

              <div>
                <label
                  htmlFor="menu-form-name"
                  className="block text-xs font-semibold text-slate-600"
                >
                  Dish Name *
                </label>
                <input
                  id="menu-form-name"
                  type="text"
                  required
                  value={formValues.name}
                  onChange={(e) =>
                    setFormValues((v) => ({ ...v, name: e.target.value }))
                  }
                  placeholder="e.g. Masala Dosa"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-[#17243A] outline-none focus:border-[#356AE6] focus:bg-white"
                />
                {formErrors.name && (
                  <p className="mt-1 text-xs text-rose-600">{formErrors.name}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="menu-form-category"
                  className="block text-xs font-semibold text-slate-600"
                >
                  Category *
                </label>
                <input
                  id="menu-form-category"
                  type="text"
                  required
                  value={formValues.category}
                  onChange={(e) =>
                    setFormValues((v) => ({ ...v, category: e.target.value }))
                  }
                  placeholder="e.g. breakfast, main, staple, beverage"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-[#17243A] outline-none focus:border-[#356AE6] focus:bg-white"
                />
                {formErrors.category && (
                  <p className="mt-1 text-xs text-rose-600">{formErrors.category}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="menu-form-description"
                  className="block text-xs font-semibold text-slate-600"
                >
                  Description
                </label>
                <textarea
                  id="menu-form-description"
                  rows={3}
                  value={formValues.description}
                  onChange={(e) =>
                    setFormValues((v) => ({ ...v, description: e.target.value }))
                  }
                  placeholder="Optional dish notes or preparation details"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-[#17243A] outline-none focus:border-[#356AE6] focus:bg-white"
                />
              </div>

              {formMode === "create" && (
                <label className="flex items-center gap-2 text-sm text-[#17243A]">
                  <input
                    type="checkbox"
                    checked={formValues.is_active}
                    onChange={(e) =>
                      setFormValues((v) => ({ ...v, is_active: e.target.checked }))
                    }
                    className="h-4 w-4 accent-[#356AE6]"
                  />
                  <span>Active for meal scheduling</span>
                </label>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={closeFormModal}
                  disabled={formSubmitting}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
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
                      ? "Adding..."
                      : "Saving..."
                    : formMode === "create"
                      ? "Add Dish"
                      : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Activate / Deactivate Confirmation Modal */}
      {statusTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="menu-status-modal-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2
              id="menu-status-modal-title"
              className="text-lg font-bold text-[#17243A]"
            >
              {statusTarget.is_active ? "Deactivate Dish" : "Activate Dish"}
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Are you sure you want to{" "}
              <span className="font-semibold text-[#17243A]">
                {statusTarget.is_active ? "deactivate" : "activate"}
              </span>{" "}
              <span className="font-semibold text-[#17243A]">{statusTarget.name}</span>?
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Current status:{" "}
              <span className="font-semibold text-[#17243A]">
                {statusTarget.is_active ? "Active" : "Inactive"}
              </span>
              . Inactive dishes cannot be newly scheduled, while historical meal records are preserved.
            </p>

            {statusError && (
              <div
                role="alert"
                className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
              >
                {statusError}
              </div>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeStatusModal}
                disabled={statusSubmitting}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmStatusChange()}
                disabled={statusSubmitting}
                className={`rounded-lg px-4 py-2 text-sm font-semibold text-white shadow-xs transition disabled:opacity-60 ${
                  statusTarget.is_active
                    ? "bg-rose-600 hover:bg-rose-700"
                    : "bg-[#356AE6] hover:bg-[#2B55BA]"
                }`}
              >
                {statusSubmitting
                  ? "Updating..."
                  : statusTarget.is_active
                    ? "Confirm Deactivate"
                    : "Confirm Activate"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
