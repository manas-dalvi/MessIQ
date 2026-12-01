"use client";

import { useCallback, useEffect, useState } from "react";
import { useMessAuth } from "@/components/mess/MessAuthContext";
import { MessShell } from "@/components/mess/MessShell";
import { ApiError } from "@/lib/api-client";
import { messClient } from "@/lib/mess-client";
import {
  validateSwipeDismissInput,
  validateSwipeResolutionInput,
} from "@/lib/mess-ops";
import type {
  AttendanceActivityRecord,
  AttendanceSummary,
  MealSessionRecord,
  ReconciliationReport,
  StudentRecord,
  SwipeExceptionRecord,
  SwipeExceptionStatus,
  SwipeResolutionStatus,
} from "@/lib/types";

const PAGE_SIZE = 15;
const EXC_PAGE_SIZE = 10;

export default function MessAttendancePage() {
  const { user, loading: authLoading } = useMessAuth();

  const [records, setRecords] = useState<AttendanceActivityRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [dateFilter, setDateFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const [summary, setSummary] = useState<AttendanceSummary | null>(null);
  const [reconciliation, setReconciliation] = useState<ReconciliationReport | null>(null);
  const [sessions, setSessions] = useState<MealSessionRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  // Manual attendance modal + search-backed student selector
  const [manualOpen, setManualOpen] = useState(false);
  const [manualSessionId, setManualSessionId] = useState("");
  const [studentSearchInput, setStudentSearchInput] = useState("");
  const [studentResults, setStudentResults] = useState<StudentRecord[]>([]);
  const [studentSearchLoading, setStudentSearchLoading] = useState(false);
  const [studentSearchError, setStudentSearchError] = useState<string | null>(null);
  const [selectedStudent, setSelectedStudent] = useState<StudentRecord | null>(null);
  const [manualStatus, setManualStatus] = useState<"verified" | "pending">("verified");
  const [manualReason, setManualReason] = useState("");
  const [manualError, setManualError] = useState<string | null>(null);
  const [manualSubmitting, setManualSubmitting] = useState(false);

  // Correction modal
  const [correctTarget, setCorrectTarget] = useState<AttendanceActivityRecord | null>(null);
  const [correctStatus, setCorrectStatus] = useState<"verified" | "pending" | "revoked">("verified");
  const [correctReason, setCorrectReason] = useState("");
  const [correctError, setCorrectError] = useState<string | null>(null);
  const [correctSubmitting, setCorrectSubmitting] = useState(false);

  // Swipe Exceptions queue & Resolve / Dismiss modals
  const [exceptions, setExceptions] = useState<SwipeExceptionRecord[]>([]);
  const [excTotal, setExcTotal] = useState(0);
  const [excPage, setExcPage] = useState(1);
  const [excTotalPages, setExcTotalPages] = useState(1);
  const [excStatusFilter, setExcStatusFilter] = useState<"" | SwipeExceptionStatus>("");
  const [excResolutionFilter, setExcResolutionFilter] = useState<"" | SwipeResolutionStatus>("pending");
  const [excLoading, setExcLoading] = useState(true);
  const [excError, setExcError] = useState<string | null>(null);

  const [resolveTarget, setResolveTarget] = useState<SwipeExceptionRecord | null>(null);
  const [resolveStudent, setResolveStudent] = useState<{ id: number; student_code: string; name: string } | null>(null);
  const [resolveSearchInput, setResolveSearchInput] = useState("");
  const [resolveSearchResults, setResolveSearchResults] = useState<StudentRecord[]>([]);
  const [resolveSearchLoading, setResolveSearchLoading] = useState(false);
  const [resolveStatus, setResolveStatus] = useState<"verified" | "pending">("verified");
  const [resolveReason, setResolveReason] = useState("");
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [resolveSubmitting, setResolveSubmitting] = useState(false);

  const [dismissTarget, setDismissTarget] = useState<SwipeExceptionRecord | null>(null);
  const [dismissReason, setDismissReason] = useState("");
  const [dismissError, setDismissError] = useState<string | null>(null);
  const [dismissSubmitting, setDismissSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [attRes, sumRes, recRes] = await Promise.all([
        messClient.listAttendance({
          session_date: dateFilter || undefined,
          verification_status: statusFilter || undefined,
          page,
          page_size: PAGE_SIZE,
        }),
        messClient.getAttendanceSummary({
          session_date: dateFilter || undefined,
        }),
        messClient.getReconciliation({
          session_date: dateFilter || undefined,
        }),
      ]);
      setRecords(attRes.items);
      setTotal(attRes.total);
      setTotalPages(Math.max(1, attRes.total_pages));
      setSummary(sumRes);
      setReconciliation(recRes);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load attendance data.");
    } finally {
      setLoading(false);
    }
  }, [dateFilter, page, statusFilter]);

  const searchActiveStudents = useCallback(async (query: string) => {
    setStudentSearchLoading(true);
    setStudentSearchError(null);
    try {
      const res = await messClient.listStudents({
        search: query.trim() || undefined,
        is_active: "true",
        page_size: 20,
      });
      setStudentResults(res.items);
    } catch (err) {
      setStudentSearchError(
        err instanceof ApiError ? err.message : "Failed to search active students."
      );
    } finally {
      setStudentSearchLoading(false);
    }
  }, []);

  const loadExceptions = useCallback(async () => {
    setExcLoading(true);
    setExcError(null);
    try {
      const res = await messClient.listSwipeExceptions({
        session_date: dateFilter || undefined,
        status: excStatusFilter,
        resolution_status: excResolutionFilter,
        page: excPage,
        page_size: EXC_PAGE_SIZE,
      });
      setExceptions(res.items);
      setExcTotal(res.total);
      setExcTotalPages(Math.max(1, res.total_pages));
    } catch (err) {
      setExcError(err instanceof ApiError ? err.message : "Failed to load swipe exceptions.");
    } finally {
      setExcLoading(false);
    }
  }, [dateFilter, excPage, excResolutionFilter, excStatusFilter]);

  useEffect(() => {
    if (authLoading || !user) return;
    let active = true;
    void Promise.resolve().then(async () => {
      if (!active) return;
      void loadData();
      void loadExceptions();
      try {
        const sessRes = await messClient.listMeals({ page: 1, page_size: 30 });
        if (active) {
          setSessions(sessRes.items);
          if (sessRes.items.length > 0 && !manualSessionId) {
            setManualSessionId(String(sessRes.items[0].id));
          }
        }
      } catch {
        // Handled cleanly
      }
    });
    return () => {
      active = false;
    };
  }, [authLoading, loadData, loadExceptions, manualSessionId, user]);

  const searchResolveStudents = async (query: string) => {
    setResolveSearchLoading(true);
    try {
      const res = await messClient.listStudents({
        search: query.trim() || undefined,
        is_active: "true",
        page_size: 25,
      });
      setResolveSearchResults(res.items);
    } catch {
      setResolveSearchResults([]);
    } finally {
      setResolveSearchLoading(false);
    }
  };

  const openResolveModal = (ev: SwipeExceptionRecord) => {
    setResolveTarget(ev);
    setResolveStudent(
      ev.student
        ? { id: ev.student.id, student_code: ev.student.student_code, name: ev.student.name }
        : null
    );
    setResolveSearchInput(ev.student ? ev.student.student_code : "");
    setResolveStatus("verified");
    setResolveReason("");
    setResolveError(null);
    void searchResolveStudents(ev.student ? ev.student.student_code : "");
  };

  const handleResolveSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!resolveTarget || resolveSubmitting) return;
    const validationErr = validateSwipeResolutionInput({
      studentId: resolveStudent?.id,
      reason: resolveReason,
    });
    if (validationErr) {
      setResolveError(validationErr);
      return;
    }
    setResolveSubmitting(true);
    setResolveError(null);
    try {
      await messClient.resolveSwipeException(resolveTarget.id, {
        student_id: resolveStudent!.id,
        verification_status: resolveStatus,
        reason: resolveReason.trim(),
      });
      setResolveTarget(null);
      setBanner(`Swipe exception #${resolveTarget.id} reconciled with canonical attendance.`);
      await Promise.all([loadData(), loadExceptions()]);
    } catch (err) {
      setResolveError(err instanceof ApiError ? err.message : "Failed to resolve swipe exception.");
    } finally {
      setResolveSubmitting(false);
    }
  };

  const openDismissModal = (ev: SwipeExceptionRecord) => {
    setDismissTarget(ev);
    setDismissReason("");
    setDismissError(null);
  };

  const handleDismissSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!dismissTarget || dismissSubmitting) return;
    const validationErr = validateSwipeDismissInput(dismissReason);
    if (validationErr) {
      setDismissError(validationErr);
      return;
    }
    setDismissSubmitting(true);
    setDismissError(null);
    try {
      await messClient.dismissSwipeException(dismissTarget.id, {
        reason: dismissReason.trim(),
      });
      setDismissTarget(null);
      setBanner(`Swipe exception #${dismissTarget.id} dismissed with audit reason.`);
      await Promise.all([loadData(), loadExceptions()]);
    } catch (err) {
      setDismissError(err instanceof ApiError ? err.message : "Failed to dismiss swipe exception.");
    } finally {
      setDismissSubmitting(false);
    }
  };

  const openManualModal = () => {
    setManualError(null);
    setStudentSearchInput("");
    setSelectedStudent(null);
    setManualReason("");
    setManualOpen(true);
    void searchActiveStudents("");
  };

  const handleManualSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (manualSubmitting) return;
    if (!selectedStudent) {
      setManualError("Please select an active student.");
      return;
    }
    if (manualReason.trim().length < 3) {
      setManualError("Reason must be at least 3 characters.");
      return;
    }

    setManualSubmitting(true);
    setManualError(null);
    try {
      await messClient.addManualAttendance({
        session_id: Number(manualSessionId),
        student_id: selectedStudent.id,
        reason: manualReason.trim(),
        verification_status: manualStatus,
      });
      setManualOpen(false);
      setManualReason("");
      setSelectedStudent(null);
      setBanner(
        `Manual attendance recorded for ${selectedStudent.name} (${selectedStudent.student_code}).`
      );
      await loadData();
    } catch (err) {
      setManualError(
        err instanceof ApiError ? err.message : "Failed to record manual attendance."
      );
    } finally {
      setManualSubmitting(false);
    }
  };

  const handleCorrectSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!correctTarget || correctSubmitting) return;
    if (correctReason.trim().length < 3) {
      setCorrectError("Correction reason must be at least 3 characters.");
      return;
    }

    setCorrectSubmitting(true);
    setCorrectError(null);
    try {
      await messClient.correctAttendance(correctTarget.id, {
        verification_status: correctStatus,
        reason: correctReason.trim(),
      });
      setCorrectTarget(null);
      setCorrectReason("");
      setBanner("Attendance status updated with audit trail.");
      await loadData();
    } catch (err) {
      setCorrectError(
        err instanceof ApiError ? err.message : "Failed to update attendance."
      );
    } finally {
      setCorrectSubmitting(false);
    }
  };

  return (
    <MessShell
      title="Attendance & Reconciliation"
      subtitle="Canonical attendance, RFID swipe reconciliation, manual entry, and audit corrections"
    >
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-3 text-xs text-[#735C4E]">
            {summary && (
              <span>
                Unique Attendance:{" "}
                <strong className="font-mono text-[#2A0E00]">
                  {summary.total_unique_attendance}
                </strong>
              </span>
            )}
            {reconciliation && (
              <span className="font-mono text-xs text-[#735C4E]">
                Swipes: <strong className="font-mono text-[#A63A00]">{reconciliation.accepted_swipes}</strong>{" "}
                accepted ·{" "}
                <strong className="font-mono text-[#735C4E]">{reconciliation.duplicate_swipes}</strong>{" "}
                duplicate ·{" "}
                <strong className="font-mono text-amber-700">
                  {reconciliation.unresolved_attempts}
                </strong>{" "}
                unresolved exceptions
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={openManualModal}
            className="rounded-lg bg-[#FF6A00] px-4 py-2 text-sm font-semibold text-[#2A0E00] shadow-xs transition hover:bg-[#E85E00]"
          >
            + Manual Attendance
          </button>
        </div>

        {banner && (
          <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            <span>{banner}</span>
            <button type="button" onClick={() => setBanner(null)} className="text-xs font-semibold underline">
              Dismiss
            </button>
          </div>
        )}

        <div className="flex flex-col gap-3 rounded-xl border border-[#F1D8C2] bg-white p-4 shadow-xs sm:flex-row sm:items-end">
          <div className="w-full sm:w-48">
            <label htmlFor="att-date" className="block text-xs font-semibold text-[#735C4E]">
              Session Date
            </label>
            <input
              id="att-date"
              type="date"
              value={dateFilter}
              onChange={(e) => {
                setDateFilter(e.target.value);
                setPage(1);
                setExcPage(1);
              }}
              className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 font-mono text-sm text-[#2A0E00] outline-none focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-[#FFF8F2]"
            />
          </div>
          <div className="w-full sm:w-48">
            <label htmlFor="att-status" className="block text-xs font-semibold text-[#735C4E]">
              Verification Status
            </label>
            <select
              id="att-status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 text-sm text-[#2A0E00] outline-none focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-[#FFF8F2]"
            >
              <option value="">All Statuses</option>
              <option value="verified">Verified</option>
              <option value="pending">Pending</option>
              <option value="revoked">Revoked</option>
            </select>
          </div>
          <button
            type="button"
            onClick={() => {
              setDateFilter("");
              setStatusFilter("");
              setPage(1);
              setExcPage(1);
            }}
            className="rounded-lg border border-[#F1D8C2] bg-white px-4 py-2 text-sm font-medium text-[#735C4E] hover:bg-[#FFF8F2]"
          >
            Clear Filters
          </button>
        </div>

        {/* Per-Session RFID Swipe Reconciliation */}
        {reconciliation && (
          <section className="overflow-hidden rounded-xl border border-[#F1D8C2] bg-white shadow-xs">
            <div className="border-b border-[#F1D8C2] bg-[#FFF8F2] px-4 py-3">
              <h2 className="text-base font-bold text-[#2A0E00]">
                Per-Session RFID Swipe Reconciliation
              </h2>
            </div>
            {reconciliation.sessions.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#735C4E]">
                No session reconciliation records match the selected date.
              </div>
            ) : (
              <div className="max-h-64 overflow-auto">
                <table className="min-w-full divide-y divide-[#F1D8C2] text-left text-xs">
                  <thead className="bg-[#FFF8F2] font-semibold text-[#735C4E] uppercase">
                    <tr>
                      <th className="px-4 py-2.5">Session</th>
                      <th className="px-4 py-2.5">Total Swipes</th>
                      <th className="px-4 py-2.5">Accepted</th>
                      <th className="px-4 py-2.5">Duplicate</th>
                      <th className="px-4 py-2.5">Failed</th>
                      <th className="px-4 py-2.5">Unmapped</th>
                      <th className="px-4 py-2.5">Canonical</th>
                      <th className="px-4 py-2.5">Manual</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1D8C2]">
                    {reconciliation.sessions.slice(0, 15).map((s) => (
                      <tr key={s.session_id} className="hover:bg-[#FFF8F2]">
                        <td className="px-4 py-2 font-mono font-medium text-[#2A0E00]">
                          {s.session_date} ({s.meal_type})
                        </td>
                        <td className="px-4 py-2 font-mono">{s.total_swipes}</td>
                        <td className="px-4 py-2 font-mono font-semibold text-[#A63A00]">{s.accepted_swipes}</td>
                        <td className="px-4 py-2 font-mono text-[#735C4E]">{s.duplicate_swipes}</td>
                        <td className="px-4 py-2 font-mono font-semibold text-amber-700">{s.failed_swipes}</td>
                        <td className="px-4 py-2 font-mono font-semibold text-amber-700">{s.unmapped_swipes}</td>
                        <td className="px-4 py-2 font-mono font-bold text-[#2A0E00]">{s.canonical_attendance}</td>
                        <td className="px-4 py-2 font-mono">{s.manual_attendance}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* Individual RFID Swipe Exceptions Queue */}
        <section className="overflow-hidden rounded-xl border border-[#F1D8C2] bg-white shadow-xs">
          <div className="flex flex-col gap-3 border-b border-[#F1D8C2] bg-[#FFF8F2] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-[#2A0E00]">
                RFID Swipe Exceptions
              </h2>
              <p className="text-xs text-[#735C4E]">
                Review failed or unmapped card swipes and resolve or dismiss them with audit logging
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter exception type"
                value={excStatusFilter}
                onChange={(e) => {
                  setExcStatusFilter(e.target.value as "" | SwipeExceptionStatus);
                  setExcPage(1);
                }}
                className="rounded-lg border border-[#F1D8C2] bg-white px-2.5 py-1.5 text-xs text-[#2A0E00] outline-none focus:border-[#FF6A00]"
              >
                <option value="">All Types</option>
                <option value="failed">Failed</option>
                <option value="unmapped">Unmapped</option>
              </select>
              <select
                aria-label="Filter resolution status"
                value={excResolutionFilter}
                onChange={(e) => {
                  setExcResolutionFilter(e.target.value as "" | SwipeResolutionStatus);
                  setExcPage(1);
                }}
                className="rounded-lg border border-[#F1D8C2] bg-white px-2.5 py-1.5 text-xs text-[#2A0E00] outline-none focus:border-[#FF6A00]"
              >
                <option value="pending">Pending</option>
                <option value="reconciled">Reconciled</option>
                <option value="dismissed">Dismissed</option>
                <option value="">All Statuses</option>
              </select>
            </div>
          </div>

          {excLoading ? (
            <div className="p-6 text-sm text-[#735C4E]">Loading swipe exceptions...</div>
          ) : excError ? (
            <div className="p-6 text-sm text-rose-700">
              <p>{excError}</p>
              <button
                type="button"
                onClick={() => void loadExceptions()}
                className="mt-2 rounded-lg bg-[#FF6A00] px-3 py-1.5 text-xs font-semibold text-[#2A0E00] hover:bg-[#E85E00]"
              >
                Retry
              </button>
            </div>
          ) : exceptions.length === 0 ? (
            <div className="p-6 text-center text-sm text-[#735C4E]">
              No swipe exceptions match the selected filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#F1D8C2] text-left text-xs">
                <thead className="bg-[#FFF8F2] font-semibold text-[#735C4E] uppercase">
                  <tr>
                    <th className="px-4 py-2.5">Swiped At / Card</th>
                    <th className="px-4 py-2.5">Session</th>
                    <th className="px-4 py-2.5">Student</th>
                    <th className="px-4 py-2.5">Exception</th>
                    <th className="px-4 py-2.5">Resolution &amp; Audit</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1D8C2]">
                  {exceptions.map((ev) => (
                    <tr key={ev.id} className="hover:bg-[#FFF8F2]">
                      <td className="px-4 py-2.5">
                        <div className="font-mono text-[#2A0E00]">
                          {new Date(ev.swiped_at).toLocaleString()}
                        </div>
                        <div className="font-mono text-[11px] text-[#735C4E]">
                          Card: {ev.card_reference ?? "—"} · #{ev.id}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[#735C4E]">
                        {ev.session ? `${ev.session.session_date} · ${ev.session.meal_type}` : "No session"}
                      </td>
                      <td className="px-4 py-2.5">
                        {ev.student ? (
                          <div>
                            <div className="font-semibold text-[#2A0E00]">{ev.student.name}</div>
                            <div className="font-mono text-[11px] text-[#735C4E]">
                              {ev.student.student_code}
                            </div>
                          </div>
                        ) : (
                          <span className="italic text-[#735C4E]">Unmapped card</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`text-xs font-semibold uppercase ${ev.status === "failed" ? "text-rose-700" : "text-amber-700"
                            }`}
                        >
                          {ev.status}
                        </span>
                        {ev.reason && (
                          <div className="mt-1 max-w-xs text-[11px] text-[#735C4E]">{ev.reason}</div>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`text-[11px] font-semibold uppercase ${ev.resolution_status === "reconciled"
                            ? "text-emerald-700"
                            : ev.resolution_status === "dismissed"
                              ? "text-[#735C4E]"
                              : "text-amber-700"
                            }`}
                        >
                          {ev.resolution_status}
                        </span>
                        {ev.resolved_at && (
                          <div className="mt-1 space-y-0.5 text-[11px] text-[#735C4E]">
                            <div>
                              By {ev.resolved_by?.name ?? `Staff #${ev.resolved_by_id}`} ·{" "}
                              {new Date(ev.resolved_at).toLocaleString()}
                            </div>
                            {ev.resolution_reason && (
                              <div className="max-w-xs text-[#2A0E00]">{ev.resolution_reason}</div>
                            )}
                            {ev.reconciled_attendance_id && (
                              <div className="font-mono text-emerald-700">
                                Attendance #{ev.reconciled_attendance_id}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {ev.resolution_status === "pending" ? (
                          <div className="inline-flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => openResolveModal(ev)}
                              className="rounded border border-[#FFB36B] bg-[#FFE2C2]/65 px-2.5 py-1 font-semibold text-[#A63A00] hover:bg-[#FF6A00]/25"
                            >
                              Resolve / Map
                            </button>
                            <button
                              type="button"
                              onClick={() => openDismissModal(ev)}
                              className="rounded border border-[#F1D8C2] bg-white px-2.5 py-1 font-medium text-[#735C4E] hover:bg-[#FFF8F2]"
                            >
                              Dismiss
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-[#735C4E]">Closed</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-[#F1D8C2] bg-[#FFF8F2] px-4 py-2.5 text-xs text-[#735C4E]">
            <span>
              Showing {exceptions.length} of {excTotal} exceptions
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={excPage <= 1 || excLoading}
                onClick={() => setExcPage((p) => Math.max(1, p - 1))}
                className="rounded border border-[#F1D8C2] bg-white px-3 py-1 font-medium text-[#2A0E00] disabled:opacity-50 hover:bg-[#FFF8F2]"
              >
                Previous
              </button>
              <span className="font-mono text-[#2A0E00]">
                Page {excPage} of {excTotalPages}
              </span>
              <button
                type="button"
                disabled={excPage >= excTotalPages || excLoading}
                onClick={() => setExcPage((p) => Math.min(excTotalPages, p + 1))}
                className="rounded border border-[#F1D8C2] bg-white px-3 py-1 font-medium text-[#2A0E00] disabled:opacity-50 hover:bg-[#FFF8F2]"
              >
                Next
              </button>
            </div>
          </div>
        </section>

        {/* Attendance Table */}
        <div className="overflow-hidden rounded-xl border border-[#F1D8C2] bg-white shadow-xs">
          {loading ? (
            <div className="p-6 text-sm text-[#735C4E]">Loading attendance records...</div>
          ) : error ? (
            <div className="p-6 text-sm text-rose-700">
              <p>{error}</p>
              <button
                type="button"
                onClick={() => void loadData()}
                className="mt-3 rounded-lg bg-[#FF6A00] px-3 py-1.5 text-xs font-semibold text-[#2A0E00] hover:bg-[#E85E00]"
              >
                Retry
              </button>
            </div>
          ) : records.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#735C4E]">
              No attendance records match your filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#F1D8C2] text-left text-sm">
                <thead className="bg-[#FFF8F2] text-xs font-semibold text-[#735C4E] uppercase">
                  <tr>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Session</th>
                    <th className="px-4 py-3">Source</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1D8C2]">
                  {records.map((rec) => (
                    <tr key={rec.id} className="hover:bg-[#FFF8F2]">
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#2A0E00]">{rec.student.name}</p>
                        <p className="font-mono text-xs text-[#735C4E]">{rec.student.student_code}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[#735C4E]">
                        {rec.session.session_date} ({rec.session.meal_type})
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[#735C4E]">{rec.source}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`text-xs font-semibold capitalize ${rec.verification_status === "verified"
                            ? "text-emerald-700"
                            : rec.verification_status === "pending"
                              ? "text-amber-700"
                              : "text-rose-700"
                            }`}
                        >
                          {rec.verification_status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setCorrectTarget(rec);
                            setCorrectStatus(
                              rec.verification_status === "verified" ? "revoked" : "verified"
                            );
                            setCorrectReason("");
                            setCorrectError(null);
                          }}
                          className="rounded-md border border-[#F1D8C2] bg-white px-2.5 py-1 text-xs font-medium text-[#2A0E00] hover:bg-[#FFF8F2]"
                        >
                          Correct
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
              Showing {records.length} of {total} records
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded border border-[#F1D8C2] bg-white px-3 py-1 font-medium text-[#2A0E00] disabled:opacity-50 hover:bg-[#FFF8F2]"
              >
                Previous
              </button>
              <span className="font-mono text-[#2A0E00]">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages || loading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded border border-[#F1D8C2] bg-white px-3 py-1 font-medium text-[#2A0E00] disabled:opacity-50 hover:bg-[#FFF8F2]"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Manual Attendance Modal */}
      {manualOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-xl border border-[#F1D8C2] bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-[#2A0E00]">Add Manual Attendance</h2>
            <form onSubmit={(e) => void handleManualSubmit(e)} className="mt-4 space-y-3">
              {manualError && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-rose-700">
                  {manualError}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-[#735C4E]">Meal Session</label>
                <select
                  value={manualSessionId}
                  onChange={(e) => setManualSessionId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 text-sm text-[#2A0E00] outline-none focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-[#FFF8F2]"
                >
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.session_date} · {s.meal_type}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#735C4E]">
                  Search Active Student (Code or Name) *
                </label>
                <div className="mt-1 flex gap-2">
                  <input
                    type="text"
                    value={studentSearchInput}
                    onChange={(e) => setStudentSearchInput(e.target.value)}
                    placeholder="e.g. SYN0185 or Aarav"
                    className="flex-1 rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 text-sm text-[#2A0E00] outline-none focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-[#FFF8F2]"
                  />
                  <button
                    type="button"
                    disabled={studentSearchLoading}
                    onClick={() => void searchActiveStudents(studentSearchInput)}
                    className="rounded-lg border border-[#F1D8C2] bg-white px-3 py-2 text-xs font-semibold text-[#2A0E00] hover:bg-[#FFF8F2] disabled:opacity-50"
                  >
                    {studentSearchLoading ? "..." : "Find"}
                  </button>
                </div>

                {selectedStudent && (
                  <div className="mt-2 flex items-center justify-between rounded-lg border border-[#FFB36B] bg-[#FFE2C2]/65 px-3 py-1.5 text-xs text-[#A63A00]">
                    <span>
                      Selected:{" "}
                      <strong className="font-mono">{selectedStudent.student_code}</strong> —{" "}
                      {selectedStudent.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedStudent(null)}
                      className="font-semibold underline"
                    >
                      Clear
                    </button>
                  </div>
                )}

                {studentSearchError && (
                  <p className="mt-1 text-xs text-amber-700">{studentSearchError}</p>
                )}

                <div className="mt-2 max-h-36 overflow-y-auto rounded-lg border border-[#F1D8C2] bg-[#FFF8F2]">
                  {studentSearchLoading ? (
                    <p className="p-2.5 text-xs text-[#735C4E]">Searching students...</p>
                  ) : studentResults.length === 0 ? (
                    <p className="p-2.5 text-xs text-[#735C4E]">
                      No active students match your search.
                    </p>
                  ) : (
                    studentResults.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setSelectedStudent(st)}
                        className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-xs hover:bg-white ${selectedStudent?.id === st.id ? "bg-[#FFE2C2] font-semibold text-[#2A0E00]" : "text-[#2A0E00]"
                          }`}
                      >
                        <span>{st.name}</span>
                        <span className="font-mono text-[#735C4E]">{st.student_code}</span>
                      </button>
                    ))
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#735C4E]">Status</label>
                <select
                  value={manualStatus}
                  onChange={(e) => setManualStatus(e.target.value as "verified" | "pending")}
                  className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 text-sm text-[#2A0E00] outline-none focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-[#FFF8F2]"
                >
                  <option value="verified">Verified</option>
                  <option value="pending">Pending</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#735C4E]">Reason *</label>
                <input
                  type="text"
                  required
                  value={manualReason}
                  onChange={(e) => setManualReason(e.target.value)}
                  placeholder="e.g. Forgot RFID card"
                  className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 text-sm text-[#2A0E00] outline-none focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-[#FFF8F2]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setManualOpen(false)}
                  className="rounded-lg border border-[#F1D8C2] px-4 py-2 text-xs font-medium text-[#735C4E] hover:bg-[#FFF8F2]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={manualSubmitting || !selectedStudent}
                  className="rounded-lg bg-[#FF6A00] px-4 py-2 text-xs font-semibold text-[#2A0E00] shadow-xs transition hover:bg-[#E85E00] disabled:opacity-50"
                >
                  {manualSubmitting ? "Saving..." : "Record Attendance"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Correction Modal */}
      {correctTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-xl border border-[#F1D8C2] bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-[#2A0E00]">Correct Attendance</h2>
            <p className="mt-1 text-xs text-[#735C4E]">
              {correctTarget.student.name} ({correctTarget.student.student_code}) ·{" "}
              {correctTarget.session.session_date} ({correctTarget.session.meal_type})
            </p>
            <form onSubmit={(e) => void handleCorrectSubmit(e)} className="mt-4 space-y-3">
              {correctError && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-rose-700">
                  {correctError}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-[#735C4E]">New Status</label>
                <select
                  value={correctStatus}
                  onChange={(e) =>
                    setCorrectStatus(e.target.value as "verified" | "pending" | "revoked")
                  }
                  className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 text-sm text-[#2A0E00] outline-none focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-[#FFF8F2]"
                >
                  <option value="verified">Verified</option>
                  <option value="pending">Pending</option>
                  <option value="revoked">Revoked</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#735C4E]">Audit Reason *</label>
                <input
                  type="text"
                  required
                  value={correctReason}
                  onChange={(e) => setCorrectReason(e.target.value)}
                  placeholder="Reason for status correction"
                  className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 text-sm text-[#2A0E00] outline-none focus:border-[#FF6A00] focus:ring-1 focus:ring-[#FF6A00]/20 focus:bg-[#FFF8F2]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCorrectTarget(null)}
                  className="rounded-lg border border-[#F1D8C2] px-4 py-2 text-xs font-medium text-[#735C4E] hover:bg-[#FFF8F2]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={correctSubmitting}
                  className="rounded-lg bg-[#FF6A00] px-4 py-2 text-xs font-semibold text-[#2A0E00] shadow-xs transition hover:bg-[#E85E00] disabled:opacity-50"
                >
                  {correctSubmitting ? "Updating..." : "Save Correction"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Resolve / Map Swipe Exception Modal */}
      {resolveTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-xl border border-[#F1D8C2] bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-[#2A0E00]">Resolve Swipe Exception #{resolveTarget.id}</h2>
            <p className="mt-1 text-xs text-[#735C4E]">
              Status: <strong className="uppercase">{resolveTarget.status}</strong> · Card:{" "}
              <span className="font-mono">{resolveTarget.card_reference ?? "—"}</span>
              {resolveTarget.session
                ? ` · ${resolveTarget.session.session_date} (${resolveTarget.session.meal_type})`
                : ""}
            </p>
            <form onSubmit={(e) => void handleResolveSubmit(e)} className="mt-4 space-y-3">
              {resolveError && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-rose-700">
                  {resolveError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#735C4E]">
                  Map / Verify Active Student *
                </label>
                <div className="mt-1 flex gap-2">
                  <input
                    type="text"
                    value={resolveSearchInput}
                    onChange={(e) => setResolveSearchInput(e.target.value)}
                    placeholder="Search student code or name"
                    className="flex-1 rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 text-sm text-[#2A0E00] outline-none focus:border-[#FF6A00] focus:bg-[#FFF8F2]"
                  />
                  <button
                    type="button"
                    disabled={resolveSearchLoading}
                    onClick={() => void searchResolveStudents(resolveSearchInput)}
                    className="rounded-lg border border-[#F1D8C2] bg-white px-3 py-2 text-xs font-semibold text-[#2A0E00] hover:bg-[#FFF8F2] disabled:opacity-50"
                  >
                    {resolveSearchLoading ? "..." : "Find"}
                  </button>
                </div>

                {resolveStudent && (
                  <div className="mt-2 flex items-center justify-between rounded-lg border border-[#FFB36B] bg-[#FFE2C2]/65 px-3 py-1.5 text-xs text-[#A63A00]">
                    <span>
                      Selected: <strong className="font-mono">{resolveStudent.student_code}</strong> —{" "}
                      {resolveStudent.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => setResolveStudent(null)}
                      className="font-semibold underline"
                    >
                      Clear
                    </button>
                  </div>
                )}

                <div className="mt-2 max-h-36 overflow-y-auto rounded-lg border border-[#F1D8C2] bg-[#FFF8F2]">
                  {resolveSearchResults.length === 0 ? (
                    <div className="p-2.5 text-xs text-[#735C4E]">
                      {resolveSearchLoading ? "Searching active students..." : "No matching active students."}
                    </div>
                  ) : (
                    resolveSearchResults.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setResolveStudent({ id: st.id, student_code: st.student_code, name: st.name })}
                        className="flex w-full items-center justify-between border-b border-[#F1D8C2] px-3 py-1.5 text-left text-xs last:border-b-0 hover:bg-[#FFE2C2]"
                      >
                        <span className="font-medium text-[#2A0E00]">
                          <span className="font-mono text-[#A63A00]">{st.student_code}</span> · {st.name}
                        </span>
                        <span className="text-[11px] text-[#735C4E]">{st.department}</span>
                      </button>
                    ))
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#735C4E]">Verification Status</label>
                <select
                  value={resolveStatus}
                  onChange={(e) => setResolveStatus(e.target.value as "verified" | "pending")}
                  className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 text-sm text-[#2A0E00] outline-none focus:border-[#FF6A00] focus:bg-[#FFF8F2]"
                >
                  <option value="verified">Verified</option>
                  <option value="pending">Pending</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#735C4E]">Audit Reason *</label>
                <input
                  type="text"
                  required
                  value={resolveReason}
                  onChange={(e) => setResolveReason(e.target.value)}
                  placeholder="e.g. Verified student ID card at mess desk"
                  className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 text-sm text-[#2A0E00] outline-none focus:border-[#FF6A00] focus:bg-[#FFF8F2]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResolveTarget(null)}
                  className="rounded-lg border border-[#F1D8C2] px-4 py-2 text-xs font-medium text-[#735C4E] hover:bg-[#FFF8F2]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={resolveSubmitting}
                  className="rounded-lg bg-[#FF6A00] px-4 py-2 text-xs font-semibold text-[#2A0E00] shadow-xs transition hover:bg-[#E85E00] disabled:opacity-50"
                >
                  {resolveSubmitting ? "Resolving..." : "Resolve & Link Attendance"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Dismiss Swipe Exception Modal */}
      {dismissTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-xl border border-[#F1D8C2] bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-[#2A0E00]">Dismiss Swipe Exception #{dismissTarget.id}</h2>
            <p className="mt-1 text-xs text-[#735C4E]">
              Card: <span className="font-mono">{dismissTarget.card_reference ?? "—"}</span>
              {dismissTarget.session
                ? ` · ${dismissTarget.session.session_date} (${dismissTarget.session.meal_type})`
                : ""}
            </p>
            <form onSubmit={(e) => void handleDismissSubmit(e)} className="mt-4 space-y-3">
              {dismissError && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-rose-700">
                  {dismissError}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-[#735C4E]">Mandatory Dismissal Reason *</label>
                <input
                  type="text"
                  required
                  value={dismissReason}
                  onChange={(e) => setDismissReason(e.target.value)}
                  placeholder="e.g. Accidental double tap after reader timeout"
                  className="mt-1 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 text-sm text-[#2A0E00] outline-none focus:border-[#FF6A00] focus:bg-[#FFF8F2]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDismissTarget(null)}
                  className="rounded-lg border border-[#F1D8C2] px-4 py-2 text-xs font-medium text-[#735C4E] hover:bg-[#FFF8F2]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={dismissSubmitting}
                  className="rounded-lg bg-[#242424] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#FFF8F2] disabled:opacity-50"
                >
                  {dismissSubmitting ? "Dismissing..." : "Confirm Dismiss"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </MessShell>
  );
}
