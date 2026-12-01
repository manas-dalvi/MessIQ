"use client";

import { useCallback, useEffect, useState } from "react";
import { useAdminAuth } from "@/components/admin/AdminAuthContext";
import { AdminShell } from "@/components/admin/AdminShell";
import { apiClient, ApiError } from "@/lib/api-client";
import {
  buildCreateStudentPayload,
  buildUpdateStudentPayload,
  emptyStudentForm,
  studentToFormValues,
  validateStudentForm,
  type StudentFormErrors,
  type StudentFormValues,
} from "@/lib/students";
import type { StudentRecord } from "@/lib/types";

const PAGE_SIZE = 15;
const ACADEMIC_YEARS = [1, 2, 3, 4, 5, 6];

export default function AdminStudentsPage() {
  const { user, loading: authLoading } = useAdminAuth();
  const [items, setItems] = useState<StudentRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);

  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [yearFilter, setYearFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  // Add / Edit modal state
  const [formMode, setFormMode] = useState<"create" | "edit" | null>(null);
  const [editingStudent, setEditingStudent] = useState<StudentRecord | null>(null);
  const [formValues, setFormValues] = useState<StudentFormValues>(emptyStudentForm());
  const [formErrors, setFormErrors] = useState<StudentFormErrors>({});
  const [formSubmitError, setFormSubmitError] = useState<string | null>(null);
  const [formSubmitting, setFormSubmitting] = useState(false);

  // Status confirmation modal state
  const [statusTarget, setStatusTarget] = useState<StudentRecord | null>(null);
  const [statusSubmitting, setStatusSubmitting] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const loadStudents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiClient.listStudents({
        search: searchQuery || undefined,
        year: yearFilter || undefined,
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
        setError("Failed to load student directory.");
      }
    } finally {
      setLoading(false);
    }
  }, [page, searchQuery, statusFilter, yearFilter]);

  useEffect(() => {
    if (authLoading || user?.role !== "admin") {
      return;
    }
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        void loadStudents();
      }
    });
    return () => {
      active = false;
    };
  }, [authLoading, loadStudents, user?.role]);

  const hasActiveFilters = Boolean(searchQuery || yearFilter || statusFilter);

  const handleSearchSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setPage(1);
    setSearchQuery(searchInput.trim());
  };

  const handleClearFilters = () => {
    setSearchInput("");
    setSearchQuery("");
    setYearFilter("");
    setStatusFilter("");
    setPage(1);
  };

  const openCreateModal = () => {
    setFormMode("create");
    setEditingStudent(null);
    setFormValues(emptyStudentForm());
    setFormErrors({});
    setFormSubmitError(null);
  };

  const openEditModal = (student: StudentRecord) => {
    setFormMode("edit");
    setEditingStudent(student);
    setFormValues(studentToFormValues(student));
    setFormErrors({});
    setFormSubmitError(null);
  };

  const closeFormModal = () => {
    if (formSubmitting) return;
    setFormMode(null);
    setEditingStudent(null);
    setFormErrors({});
    setFormSubmitError(null);
  };

  const handleFormSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (formSubmitting) return;

    const validationErrors = validateStudentForm(formValues);
    if (Object.keys(validationErrors).length > 0) {
      setFormErrors(validationErrors);
      return;
    }

    setFormErrors({});
    setFormSubmitError(null);

    if (formMode === "edit" && editingStudent) {
      const updatePayload = buildUpdateStudentPayload(editingStudent, formValues);
      if (!updatePayload) {
        setFormSubmitError("No changes detected.");
        return;
      }

      setFormSubmitting(true);
      try {
        const updated = await apiClient.updateStudent(editingStudent.id, updatePayload);
        setFormMode(null);
        setEditingStudent(null);
        setBanner({
          type: "success",
          text: `Updated student ${updated.name} (${updated.student_code}).`,
        });
        await loadStudents();
      } catch (err) {
        setFormSubmitError(
          err instanceof ApiError ? err.message : "Failed to update student."
        );
      } finally {
        setFormSubmitting(false);
      }
      return;
    }

    if (formMode === "create") {
      setFormSubmitting(true);
      try {
        const created = await apiClient.createStudent(
          buildCreateStudentPayload(formValues)
        );
        setFormMode(null);
        setBanner({
          type: "success",
          text: `Registered student ${created.name} (${created.student_code}).`,
        });
        await loadStudents();
      } catch (err) {
        setFormSubmitError(
          err instanceof ApiError ? err.message : "Failed to register student."
        );
      } finally {
        setFormSubmitting(false);
      }
    }
  };

  const openStatusModal = (student: StudentRecord) => {
    setStatusTarget(student);
    setStatusError(null);
  };

  const closeStatusModal = () => {
    if (statusSubmitting) return;
    setStatusTarget(null);
    setStatusError(null);
  };

  const handleConfirmStatusChange = async () => {
    if (!statusTarget || statusSubmitting) return;
    const nextActive = !statusTarget.is_active;

    setStatusSubmitting(true);
    setStatusError(null);
    try {
      const updated = await apiClient.updateStudentStatus(statusTarget.id, nextActive);
      setStatusTarget(null);
      setBanner({
        type: "success",
        text: `${updated.name} (${updated.student_code}) is now ${
          updated.is_active ? "active" : "inactive"
        }.`,
      });
      await loadStudents();
    } catch (err) {
      setStatusError(
        err instanceof ApiError ? err.message : "Failed to update student status."
      );
    } finally {
      setStatusSubmitting(false);
    }
  };

  return (
    <AdminShell
      title="Students"
      subtitle="Manage hostel student roster, enrollment details, and active status"
    >
      <div className="space-y-5">
        {/* Top Action Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-600">
            Showing <span className="font-mono font-semibold text-[#17243A]">{total}</span>{" "}
            {hasActiveFilters ? "matching" : "registered"} students
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center rounded-lg bg-[#356AE6] px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-[#2B55BA]"
          >
            + Add Student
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
              htmlFor="student-search"
              className="block text-xs font-semibold text-slate-600"
            >
              Search
            </label>
            <input
              id="student-search"
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Student name, code, or email..."
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-[#17243A] outline-none focus:border-[#356AE6] focus:bg-white"
            />
          </div>

          <div className="w-full lg:w-40">
            <label
              htmlFor="student-year"
              className="block text-xs font-semibold text-slate-600"
            >
              Academic Year
            </label>
            <select
              id="student-year"
              value={yearFilter}
              onChange={(e) => {
                setYearFilter(e.target.value);
                setPage(1);
              }}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-[#17243A] outline-none focus:border-[#356AE6] focus:bg-white"
            >
              <option value="">All Years</option>
              {ACADEMIC_YEARS.map((yr) => (
                <option key={yr} value={String(yr)}>
                  Year {yr}
                </option>
              ))}
            </select>
          </div>

          <div className="w-full lg:w-44">
            <label
              htmlFor="student-status"
              className="block text-xs font-semibold text-slate-600"
            >
              Status
            </label>
            <select
              id="student-status"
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

        {/* Directory Container */}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          {loading ? (
            <div className="divide-y divide-slate-100 p-4" aria-label="Loading students">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="flex animate-pulse items-center justify-between gap-4 py-3.5"
                >
                  <div className="flex flex-1 items-center gap-4">
                    <div className="h-4 w-20 rounded bg-slate-200" />
                    <div className="h-4 w-36 rounded bg-slate-100" />
                    <div className="hidden h-4 w-44 rounded bg-slate-50 md:block" />
                  </div>
                  <div className="h-6 w-24 rounded bg-slate-100" />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="p-6 text-sm text-rose-700">
              <p className="font-semibold">Error loading students</p>
              <p className="mt-1">{error}</p>
              <button
                type="button"
                onClick={() => void loadStudents()}
                className="mt-3 rounded-lg bg-[#356AE6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2B55BA]"
              >
                Retry
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-[#17243A]">
                No students match your current filters.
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
                      <th className="px-4 py-3">Student Code</th>
                      <th className="px-4 py-3">Name</th>
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Department</th>
                      <th className="px-4 py-3">Year</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {items.map((student) => (
                      <tr key={student.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-[#356AE6]">
                          {student.student_code}
                        </td>
                        <td className="px-4 py-3 font-medium text-[#17243A]">
                          {student.name}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600">
                          {student.email ?? (
                            <span className="font-sans text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {student.department}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600">
                          Year {student.year}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`text-xs font-semibold ${
                              student.is_active ? "text-emerald-700" : "text-slate-500"
                            }`}
                          >
                            {student.is_active ? "Active" : "Inactive"}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openEditModal(student)}
                              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => openStatusModal(student)}
                              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                                student.is_active
                                  ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                  : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                              }`}
                            >
                              {student.is_active ? "Deactivate" : "Activate"}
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
                {items.map((student) => (
                  <div key={student.id} className="space-y-2.5 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-xs font-semibold text-[#356AE6]">
                          {student.student_code}
                        </p>
                        <p className="font-medium text-[#17243A]">{student.name}</p>
                      </div>
                      <span
                        className={`text-xs font-semibold ${
                          student.is_active ? "text-emerald-700" : "text-slate-500"
                        }`}
                      >
                        {student.is_active ? "Active" : "Inactive"}
                      </span>
                    </div>
                    <div className="space-y-1 text-xs text-slate-600">
                      <p>
                        {student.department} ·{" "}
                        <span className="font-mono">Year {student.year}</span>
                      </p>
                      {student.email && (
                        <p className="font-mono text-slate-500">{student.email}</p>
                      )}
                    </div>
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(student)}
                        className="flex-1 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#17243A]"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => openStatusModal(student)}
                        className={`flex-1 rounded-md border px-3 py-1.5 text-xs font-medium ${
                          student.is_active
                            ? "border-rose-200 bg-rose-50 text-rose-700"
                            : "border-emerald-200 bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {student.is_active ? "Deactivate" : "Activate"}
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
              of <span className="font-mono font-semibold text-[#17243A]">{total}</span> students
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

      {/* Add / Edit Student Modal */}
      {formMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="student-modal-title"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <h2
                  id="student-modal-title"
                  className="text-lg font-bold text-[#17243A]"
                >
                  {formMode === "create" ? "Add New Student" : "Edit Student Record"}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {formMode === "create"
                    ? "Register a student in the hostel mess directory."
                    : `Editing ${editingStudent?.name} (${editingStudent?.student_code})`}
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

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="form-student-code"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Student Code *
                  </label>
                  <input
                    id="form-student-code"
                    type="text"
                    required
                    value={formValues.student_code}
                    onChange={(e) =>
                      setFormValues((v) => ({ ...v, student_code: e.target.value }))
                    }
                    placeholder="e.g. STU2026001"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm text-[#17243A] outline-none focus:border-[#356AE6] focus:bg-white"
                  />
                  {formErrors.student_code && (
                    <p className="mt-1 text-xs text-rose-600">{formErrors.student_code}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="form-year"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Academic Year *
                  </label>
                  <select
                    id="form-year"
                    value={formValues.year}
                    onChange={(e) =>
                      setFormValues((v) => ({ ...v, year: e.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-[#17243A] outline-none focus:border-[#356AE6] focus:bg-white"
                  >
                    {ACADEMIC_YEARS.map((yr) => (
                      <option key={yr} value={String(yr)}>
                        Year {yr}
                      </option>
                    ))}
                  </select>
                  {formErrors.year && (
                    <p className="mt-1 text-xs text-rose-600">{formErrors.year}</p>
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="form-name"
                  className="block text-xs font-semibold text-slate-600"
                >
                  Full Name *
                </label>
                <input
                  id="form-name"
                  type="text"
                  required
                  value={formValues.name}
                  onChange={(e) =>
                    setFormValues((v) => ({ ...v, name: e.target.value }))
                  }
                  placeholder="Student full name"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-[#17243A] outline-none focus:border-[#356AE6] focus:bg-white"
                />
                {formErrors.name && (
                  <p className="mt-1 text-xs text-rose-600">{formErrors.name}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="form-department"
                  className="block text-xs font-semibold text-slate-600"
                >
                  Department *
                </label>
                <input
                  id="form-department"
                  type="text"
                  required
                  value={formValues.department}
                  onChange={(e) =>
                    setFormValues((v) => ({ ...v, department: e.target.value }))
                  }
                  placeholder="e.g. Computer Science"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-[#17243A] outline-none focus:border-[#356AE6] focus:bg-white"
                />
                {formErrors.department && (
                  <p className="mt-1 text-xs text-rose-600">{formErrors.department}</p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="form-email"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Email
                  </label>
                  <input
                    id="form-email"
                    type="email"
                    value={formValues.email}
                    onChange={(e) =>
                      setFormValues((v) => ({ ...v, email: e.target.value }))
                    }
                    placeholder="student@example.edu"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-[#17243A] outline-none focus:border-[#356AE6] focus:bg-white"
                  />
                  {formErrors.email && (
                    <p className="mt-1 text-xs text-rose-600">{formErrors.email}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="form-phone"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Phone
                  </label>
                  <input
                    id="form-phone"
                    type="text"
                    value={formValues.phone}
                    onChange={(e) =>
                      setFormValues((v) => ({ ...v, phone: e.target.value }))
                    }
                    placeholder="Optional contact number"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-[#17243A] outline-none focus:border-[#356AE6] focus:bg-white"
                  />
                  {formErrors.phone && (
                    <p className="mt-1 text-xs text-rose-600">{formErrors.phone}</p>
                  )}
                </div>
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
                  <span>Active account</span>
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
                      ? "Creating..."
                      : "Saving..."
                    : formMode === "create"
                      ? "Create Student"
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
          aria-labelledby="status-modal-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2
              id="status-modal-title"
              className="text-lg font-bold text-[#17243A]"
            >
              {statusTarget.is_active ? "Deactivate Student" : "Activate Student"}
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Are you sure you want to{" "}
              <span className="font-semibold text-[#17243A]">
                {statusTarget.is_active ? "deactivate" : "activate"}
              </span>{" "}
              <span className="font-semibold text-[#17243A]">{statusTarget.name}</span> (
              <span className="font-mono text-xs">{statusTarget.student_code}</span>)?
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Current status:{" "}
              <span className="font-semibold text-[#17243A]">
                {statusTarget.is_active ? "Active" : "Inactive"}
              </span>
              . Historical attendance and feedback records are preserved.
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
