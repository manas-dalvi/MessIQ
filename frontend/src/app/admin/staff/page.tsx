"use client";

import { useCallback, useEffect, useState } from "react";
import { useAdminAuth } from "@/components/admin/AdminAuthContext";
import { AdminShell } from "@/components/admin/AdminShell";
import { apiClient, ApiError } from "@/lib/api-client";
import {
  buildCreateStaffPayload,
  buildUpdateStaffPayload,
  canChangeStaffRole,
  canToggleStaffStatus,
  emptyStaffForm,
  staffToFormValues,
  validateStaffForm,
  type StaffFormErrors,
  type StaffFormValues,
} from "@/lib/staff";
import type { AdminRole, StaffRecord } from "@/lib/types";

const PAGE_SIZE = 15;

export default function AdminStaffPage() {
  const { user, loading: authLoading } = useAdminAuth();
  const [items, setItems] = useState<StaffRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);

  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<"" | AdminRole>("");
  const [statusFilter, setStatusFilter] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  // Add / Edit modal state
  const [formMode, setFormMode] = useState<"create" | "edit" | null>(null);
  const [editingStaff, setEditingStaff] = useState<StaffRecord | null>(null);
  const [formValues, setFormValues] = useState<StaffFormValues>(emptyStaffForm());
  const [formErrors, setFormErrors] = useState<StaffFormErrors>({});
  const [formSubmitError, setFormSubmitError] = useState<string | null>(null);
  const [formSubmitting, setFormSubmitting] = useState(false);

  // Status confirmation modal state
  const [statusTarget, setStatusTarget] = useState<StaffRecord | null>(null);
  const [statusSubmitting, setStatusSubmitting] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  // Role change confirmation modal state
  const [roleTarget, setRoleTarget] = useState<{
    member: StaffRecord;
    nextRole: AdminRole;
  } | null>(null);
  const [roleSubmitting, setRoleSubmitting] = useState(false);
  const [roleError, setRoleError] = useState<string | null>(null);

  const loadStaff = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiClient.listStaff({
        search: searchQuery || undefined,
        role: roleFilter || undefined,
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
        setError("Failed to load staff directory.");
      }
    } finally {
      setLoading(false);
    }
  }, [page, roleFilter, searchQuery, statusFilter]);

  useEffect(() => {
    if (authLoading || user?.role !== "admin") {
      return;
    }
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        void loadStaff();
      }
    });
    return () => {
      active = false;
    };
  }, [authLoading, loadStaff, user?.role]);

  const hasActiveFilters = Boolean(searchQuery || roleFilter || statusFilter);

  const handleSearchSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setPage(1);
    setSearchQuery(searchInput.trim());
  };

  const handleClearFilters = () => {
    setSearchInput("");
    setSearchQuery("");
    setRoleFilter("");
    setStatusFilter("");
    setPage(1);
  };

  const openCreateModal = () => {
    setFormMode("create");
    setEditingStaff(null);
    setFormValues(emptyStaffForm());
    setFormErrors({});
    setFormSubmitError(null);
  };

  const openEditModal = (member: StaffRecord) => {
    setFormMode("edit");
    setEditingStaff(member);
    setFormValues(staffToFormValues(member));
    setFormErrors({});
    setFormSubmitError(null);
  };

  const closeFormModal = () => {
    if (formSubmitting) return;
    setFormMode(null);
    setEditingStaff(null);
    setFormValues(emptyStaffForm());
    setFormErrors({});
    setFormSubmitError(null);
  };

  const handleFormSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (formSubmitting || !formMode) return;

    const validationErrors = validateStaffForm(formValues, formMode);
    if (Object.keys(validationErrors).length > 0) {
      setFormErrors(validationErrors);
      return;
    }

    setFormErrors({});
    setFormSubmitError(null);

    if (formMode === "edit" && editingStaff) {
      const updatePayload = buildUpdateStaffPayload(editingStaff, formValues);
      if (!updatePayload) {
        setFormSubmitError("No changes detected.");
        return;
      }

      setFormSubmitting(true);
      try {
        const updated = await apiClient.updateStaff(editingStaff.id, updatePayload);
        setFormMode(null);
        setEditingStaff(null);
        setBanner({
          type: "success",
          text: `Updated staff account for ${updated.name} (${updated.email}).`,
        });
        await loadStaff();
      } catch (err) {
        setFormSubmitError(
          err instanceof ApiError ? err.message : "Failed to update staff account."
        );
      } finally {
        setFormSubmitting(false);
      }
      return;
    }

    if (formMode === "create") {
      setFormSubmitting(true);
      try {
        const created = await apiClient.createStaff(
          buildCreateStaffPayload(formValues)
        );
        setFormMode(null);
        setFormValues(emptyStaffForm());
        setBanner({
          type: "success",
          text: `Created mess staff account for ${created.name} (${created.email}).`,
        });
        await loadStaff();
      } catch (err) {
        setFormSubmitError(
          err instanceof ApiError ? err.message : "Failed to create staff account."
        );
      } finally {
        setFormSubmitting(false);
      }
    }
  };

  const openStatusModal = (member: StaffRecord) => {
    const check = canToggleStaffStatus(member, user?.id);
    if (!check.allowed) {
      setBanner({ type: "error", text: check.reason || "Action not allowed." });
      return;
    }
    setStatusTarget(member);
    setStatusError(null);
  };

  const closeStatusModal = () => {
    if (statusSubmitting) return;
    setStatusTarget(null);
    setStatusError(null);
  };

  const handleConfirmStatusChange = async () => {
    if (!statusTarget || statusSubmitting) return;
    const check = canToggleStaffStatus(statusTarget, user?.id);
    if (!check.allowed) {
      setStatusError(check.reason || "Action not allowed.");
      return;
    }

    setStatusSubmitting(true);
    setStatusError(null);
    try {
      const updated = await apiClient.updateStaffStatus(
        statusTarget.id,
        !statusTarget.is_active
      );
      setStatusTarget(null);
      setBanner({
        type: "success",
        text: `${updated.name} (${updated.email}) is now ${
          updated.is_active ? "active" : "inactive"
        }.`,
      });
      await loadStaff();
    } catch (err) {
      setStatusError(
        err instanceof ApiError ? err.message : "Failed to update staff status."
      );
    } finally {
      setStatusSubmitting(false);
    }
  };

  const openRoleModal = (member: StaffRecord) => {
    const nextRole: AdminRole = member.role === "admin" ? "mess_staff" : "admin";
    const check = canChangeStaffRole(member, nextRole, user?.id);
    if (!check.allowed) {
      setBanner({ type: "error", text: check.reason || "Action not allowed." });
      return;
    }
    setRoleTarget({ member, nextRole });
    setRoleError(null);
  };

  const closeRoleModal = () => {
    if (roleSubmitting) return;
    setRoleTarget(null);
    setRoleError(null);
  };

  const handleConfirmRoleChange = async () => {
    if (!roleTarget || roleSubmitting) return;
    const check = canChangeStaffRole(
      roleTarget.member,
      roleTarget.nextRole,
      user?.id
    );
    if (!check.allowed) {
      setRoleError(check.reason || "Action not allowed.");
      return;
    }

    setRoleSubmitting(true);
    setRoleError(null);
    try {
      const updated = await apiClient.updateStaffRole(
        roleTarget.member.id,
        roleTarget.nextRole
      );
      setRoleTarget(null);
      setBanner({
        type: "success",
        text: `${updated.name} (${updated.email}) role changed to ${
          updated.role === "admin" ? "Administrator" : "Mess Staff"
        }.`,
      });
      await loadStaff();
    } catch (err) {
      setRoleError(
        err instanceof ApiError ? err.message : "Failed to update staff role."
      );
    } finally {
      setRoleSubmitting(false);
    }
  };

  return (
    <AdminShell
      title="Staff & Administrators"
      subtitle="Admin-only management of mess staff and administrator portal accounts"
    >
      <div className="space-y-5">
        {/* Top Action Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-600">
            Showing <span className="font-mono font-semibold text-[#17243A]">{total}</span>{" "}
            {hasActiveFilters ? "matching" : "registered"} portal accounts
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center rounded-lg bg-[#356AE6] px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-[#2B55BA]"
          >
            + Add Mess Staff
          </button>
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
          onSubmit={handleSearchSubmit}
          className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs lg:flex-row lg:items-end"
        >
          <div className="flex-1">
            <label
              htmlFor="staff-search"
              className="block text-xs font-semibold text-slate-600"
            >
              Search
            </label>
            <input
              id="staff-search"
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Name or email..."
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-[#17243A] outline-none focus:border-[#356AE6] focus:bg-white"
            />
          </div>

          <div className="w-full lg:w-44">
            <label
              htmlFor="staff-role"
              className="block text-xs font-semibold text-slate-600"
            >
              Role
            </label>
            <select
              id="staff-role"
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value as "" | AdminRole);
                setPage(1);
              }}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-[#17243A] outline-none focus:border-[#356AE6] focus:bg-white"
            >
              <option value="">All Roles</option>
              <option value="admin">Administrator</option>
              <option value="mess_staff">Mess Staff</option>
            </select>
          </div>

          <div className="w-full lg:w-44">
            <label
              htmlFor="staff-status"
              className="block text-xs font-semibold text-slate-600"
            >
              Status
            </label>
            <select
              id="staff-status"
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
              disabled={!hasActiveFilters && !searchInput}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Clear Filters
            </button>
          </div>
        </form>

        {/* Directory Card */}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          {loading ? (
            <div className="divide-y divide-slate-100 p-4" aria-label="Loading staff">
              {Array.from({ length: 5 }).map((_, idx) => (
                <div
                  key={idx}
                  className="flex animate-pulse items-center justify-between gap-4 py-3.5"
                >
                  <div className="flex flex-1 items-center gap-4">
                    <div className="h-4 w-32 rounded bg-slate-200" />
                    <div className="h-4 w-44 rounded bg-slate-100" />
                  </div>
                  <div className="h-6 w-28 rounded bg-slate-100" />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="p-6 text-sm text-rose-700">
              <p className="font-semibold">Error loading staff accounts</p>
              <p className="mt-1">{error}</p>
              <button
                type="button"
                onClick={() => void loadStaff()}
                className="mt-3 rounded-lg bg-[#356AE6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2B55BA]"
              >
                Retry
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-[#17243A]">
                No staff accounts match your current filters.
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
                      <th className="px-4 py-3">Name</th>
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Role</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Created</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {items.map((member) => {
                      const isSelf = member.id === user?.id;
                      const statusAllowed = canToggleStaffStatus(member, user?.id).allowed;
                      const nextRole: AdminRole =
                        member.role === "admin" ? "mess_staff" : "admin";
                      const roleAllowed = canChangeStaffRole(
                        member,
                        nextRole,
                        user?.id
                      ).allowed;

                      return (
                        <tr key={member.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-medium text-[#17243A]">
                            <span>{member.name}</span>
                            {isSelf && (
                              <span className="ml-2 rounded-xs bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                                You
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-600">
                            {member.email}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`text-xs font-semibold ${
                                member.role === "admin" ? "text-[#356AE6]" : "text-slate-600"
                              }`}
                            >
                              {member.role === "admin" ? "Administrator" : "Mess Staff"}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`text-xs font-semibold ${
                                member.is_active ? "text-emerald-700" : "text-slate-500"
                              }`}
                            >
                              {member.is_active ? "Active" : "Inactive"}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-500">
                            {member.created_at.slice(0, 10)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => openEditModal(member)}
                                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                disabled={!roleAllowed}
                                onClick={() => openRoleModal(member)}
                                title={
                                  roleAllowed
                                    ? undefined
                                    : "Cannot demote your own administrator account"
                                }
                                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
                              >
                                {member.role === "admin"
                                  ? "Make Staff"
                                  : "Make Admin"}
                              </button>
                              <button
                                type="button"
                                disabled={!statusAllowed}
                                onClick={() => openStatusModal(member)}
                                title={
                                  statusAllowed
                                    ? undefined
                                    : "Cannot deactivate your own administrator account"
                                }
                                className={`rounded-md border px-2.5 py-1 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-45 ${
                                  member.is_active
                                    ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                    : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                }`}
                              >
                                {member.is_active ? "Deactivate" : "Activate"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card Layout */}
              <div className="divide-y divide-slate-100 md:hidden">
                {items.map((member) => {
                  const isSelf = member.id === user?.id;
                  const statusAllowed = canToggleStaffStatus(member, user?.id).allowed;
                  const nextRole: AdminRole =
                    member.role === "admin" ? "mess_staff" : "admin";
                  const roleAllowed = canChangeStaffRole(
                    member,
                    nextRole,
                    user?.id
                  ).allowed;

                  return (
                    <div key={member.id} className="space-y-2.5 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-medium text-[#17243A]">
                            {member.name}
                            {isSelf && (
                              <span className="ml-2 text-xs font-normal text-slate-500">
                                (You)
                              </span>
                            )}
                          </p>
                          <p className="font-mono text-xs text-slate-600">{member.email}</p>
                        </div>
                        <span
                          className={`text-xs font-semibold ${
                            member.is_active ? "text-emerald-700" : "text-slate-500"
                          }`}
                        >
                          {member.is_active ? "Active" : "Inactive"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs text-slate-600">
                        <span>
                          {member.role === "admin" ? "Administrator" : "Mess Staff"}
                        </span>
                        <span className="font-mono text-slate-500">{member.created_at.slice(0, 10)}</span>
                      </div>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(member)}
                          className="flex-1 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#17243A]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={!roleAllowed}
                          onClick={() => openRoleModal(member)}
                          className="flex-1 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-[#17243A] disabled:opacity-45"
                        >
                          {member.role === "admin" ? "Make Staff" : "Make Admin"}
                        </button>
                        <button
                          type="button"
                          disabled={!statusAllowed}
                          onClick={() => openStatusModal(member)}
                          className={`flex-1 rounded-md border px-3 py-1.5 text-xs font-medium disabled:opacity-45 ${
                            member.is_active
                              ? "border-rose-200 bg-rose-50 text-rose-700"
                              : "border-emerald-200 bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          {member.is_active ? "Deactivate" : "Activate"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {/* Pagination Footer */}
          <div className="flex flex-col items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500 sm:flex-row">
            <span>
              Showing <span className="font-mono font-semibold text-[#17243A]">{items.length}</span>{" "}
              of <span className="font-mono font-semibold text-[#17243A]">{total}</span> accounts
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

      {/* Add / Edit Staff Modal */}
      {formMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="staff-modal-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <h2
                  id="staff-modal-title"
                  className="text-lg font-bold text-[#17243A]"
                >
                  {formMode === "create" ? "Add Mess Staff Account" : "Edit Staff Profile"}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {formMode === "create"
                    ? "New accounts are created with the Mess Staff role."
                    : `Updating ${editingStaff?.name} (${editingStaff?.email})`}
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
                  htmlFor="staff-form-name"
                  className="block text-xs font-semibold text-slate-600"
                >
                  Full Name *
                </label>
                <input
                  id="staff-form-name"
                  type="text"
                  required
                  value={formValues.name}
                  onChange={(e) =>
                    setFormValues((v) => ({ ...v, name: e.target.value }))
                  }
                  placeholder="Staff member full name"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-[#17243A] outline-none focus:border-[#356AE6] focus:bg-white"
                />
                {formErrors.name && (
                  <p className="mt-1 text-xs text-rose-600">{formErrors.name}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="staff-form-email"
                  className="block text-xs font-semibold text-slate-600"
                >
                  Email Address *
                </label>
                <input
                  id="staff-form-email"
                  type="email"
                  required
                  value={formValues.email}
                  onChange={(e) =>
                    setFormValues((v) => ({ ...v, email: e.target.value }))
                  }
                  placeholder="staff@messiq.example.test"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-[#17243A] outline-none focus:border-[#356AE6] focus:bg-white"
                />
                {formErrors.email && (
                  <p className="mt-1 text-xs text-rose-600">{formErrors.email}</p>
                )}
              </div>

              {formMode === "create" && (
                <>
                  <div>
                    <label
                      htmlFor="staff-form-password"
                      className="block text-xs font-semibold text-slate-600"
                    >
                      Initial Password (min 8 characters) *
                    </label>
                    <input
                      id="staff-form-password"
                      type="password"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={formValues.password}
                      onChange={(e) =>
                        setFormValues((v) => ({ ...v, password: e.target.value }))
                      }
                      placeholder="Minimum 8 characters"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-[#17243A] outline-none focus:border-[#356AE6] focus:bg-white"
                    />
                    {formErrors.password && (
                      <p className="mt-1 text-xs text-rose-600">
                        {formErrors.password}
                      </p>
                    )}
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                    Role: <span className="font-mono font-semibold text-[#17243A]">mess_staff</span>{" "}
                    (Administrator elevation requires an explicit role update after creation.)
                  </div>

                  <label className="flex items-center gap-2 text-sm text-[#17243A]">
                    <input
                      type="checkbox"
                      checked={formValues.is_active}
                      onChange={(e) =>
                        setFormValues((v) => ({ ...v, is_active: e.target.checked }))
                      }
                      className="h-4 w-4 accent-[#356AE6]"
                    />
                    <span>Active account</span>
                  </label>
                </>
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
                      ? "Creating..."
                      : "Saving..."
                    : formMode === "create"
                      ? "Create Account"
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
          aria-labelledby="staff-status-modal-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2
              id="staff-status-modal-title"
              className="text-lg font-bold text-[#17243A]"
            >
              {statusTarget.is_active ? "Deactivate Account" : "Activate Account"}
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Are you sure you want to{" "}
              <span className="font-semibold text-[#17243A]">
                {statusTarget.is_active ? "deactivate" : "activate"}
              </span>{" "}
              <span className="font-semibold text-[#17243A]">{statusTarget.name}</span> (
              <span className="font-mono text-xs">{statusTarget.email}</span>)?
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Current status:{" "}
              <span className="font-semibold text-[#17243A]">
                {statusTarget.is_active ? "Active" : "Inactive"}
              </span>
              . At least one active administrator account is always preserved.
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

      {/* Role Change Confirmation Modal */}
      {roleTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="staff-role-modal-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2
              id="staff-role-modal-title"
              className="text-lg font-bold text-[#17243A]"
            >
              Confirm Role Change
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Change <span className="font-semibold text-[#17243A]">{roleTarget.member.name}</span>{" "}
              (<span className="font-mono text-xs">{roleTarget.member.email}</span>) from{" "}
              <span className="font-mono font-semibold">{roleTarget.member.role}</span> to{" "}
              <span className="font-mono font-semibold text-[#356AE6]">
                {roleTarget.nextRole}
              </span>
              ?
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Administrators have full control over portal accounts and configuration. At least
              one active administrator is always protected.
            </p>

            {roleError && (
              <div
                role="alert"
                className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
              >
                {roleError}
              </div>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeRoleModal}
                disabled={roleSubmitting}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmRoleChange()}
                disabled={roleSubmitting}
                className="rounded-lg bg-[#356AE6] px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-[#2B55BA] disabled:opacity-60"
              >
                {roleSubmitting ? "Updating..." : "Confirm Role Change"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
