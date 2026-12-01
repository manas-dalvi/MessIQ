"use client";

import { useEffect, useState, type FormEvent } from "react";

import {
  MAX_FEEDBACK_COMMENT_LENGTH,
  RATING_SCALE_LABELS,
  formatFeedbackError,
  markDishSubmitted,
  validateFeedbackSubmission,
  validateStudentCode,
} from "@/lib/student-feedback";
import type {
  EligibleMealSession,
  EligibleSessionsResponse,
  FeedbackPublicResponse,
} from "@/lib/types";

interface DishDraft {
  rating: number | null;
  comment: string;
}

const DEMO_STUDENT_CODES = ["SYN0001", "SYN0002", "SYN0003"] as const;

type DemoEligibilityState =
  | { status: "loading" }
  | { status: "ready"; eligibleCount: number }
  | { status: "error" };

function formatDemoEligibilityLabel(state: DemoEligibilityState | undefined): string {
  if (!state || state.status === "loading") return "(Checking...)";
  if (state.status === "error") return "(Unavailable)";
  if (state.eligibleCount === 0) return "(No eligible meals)";
  return `(${state.eligibleCount} eligible meal${state.eligibleCount === 1 ? "" : "s"})`;
}

function formatMealType(mealType: string): string {
  return mealType.charAt(0).toUpperCase() + mealType.slice(1);
}

function formatTimeRange(start: string | null, end: string | null): string {
  if (!start && !end) return "Scheduled window";
  const s = start ? start.slice(0, 5) : "--:--";
  const e = end ? end.slice(0, 5) : "--:--";
  return `${s} – ${e}`;
}

export default function StudentFeedbackPage() {
  const [hasStartedFeedback, setHasStartedFeedback] = useState(false);
  const [studentCodeInput, setStudentCodeInput] = useState("");
  const [activeStudentCode, setActiveStudentCode] = useState<string | null>(null);
  const [sessions, setSessions] = useState<EligibleMealSession[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(null);

  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [emptyEligibilityCode, setEmptyEligibilityCode] = useState<string | null>(null);
  const [demoEligibility, setDemoEligibility] = useState<
    Record<string, DemoEligibilityState>
  >(() =>
    Object.fromEntries(
      DEMO_STUDENT_CODES.map((code) => [code, { status: "loading" }])
    )
  );

  const [drafts, setDrafts] = useState<Record<number, DishDraft>>({});
  const [submittingDishId, setSubmittingDishId] = useState<number | null>(null);
  const [dishErrors, setDishErrors] = useState<Record<number, string>>({});
  const [lastConfirmation, setLastConfirmation] = useState<{
    dishName: string;
    response: FeedbackPublicResponse;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadDemoEligibility() {
      const results = await Promise.all(
        DEMO_STUDENT_CODES.map(async (code): Promise<[string, DemoEligibilityState]> => {
          try {
            const res = await fetch(
              `/api/public/feedback/eligible-sessions?student_code=${encodeURIComponent(
                code
              )}`,
              {
                method: "GET",
                cache: "no-store",
                signal: controller.signal,
              }
            );
            if (res.status === 403 || res.status === 404) {
              return [code, { status: "ready", eligibleCount: 0 }];
            }
            if (!res.ok) {
              return [code, { status: "error" }];
            }
            const payload = (await res.json()) as EligibleSessionsResponse;
            return [
              code,
              {
                status: "ready",
                eligibleCount: Array.isArray(payload.sessions)
                  ? payload.sessions.length
                  : 0,
              },
            ];
          } catch {
            if (controller.signal.aborted) {
              return [code, { status: "loading" }];
            }
            return [code, { status: "error" }];
          }
        })
      );

      if (!controller.signal.aborted) {
        setDemoEligibility(Object.fromEntries(results));
      }
    }

    void loadDemoEligibility();
    return () => controller.abort();
  }, []);

  const selectedSession =
    sessions.find((s) => s.session_id === selectedSessionId) ?? null;

  async function performLookup(code: string) {
    setLookupError(null);
    setEmptyEligibilityCode(null);
    setLastConfirmation(null);
    setActiveStudentCode(null);
    setSessions([]);
    setSelectedSessionId(null);
    setDrafts({});
    setDishErrors({});

    const check = validateStudentCode(code);
    if (!check.ok) {
      setLookupError(check.error);
      return;
    }

    setLookupLoading(true);
    try {
      const res = await fetch(
        `/api/public/feedback/eligible-sessions?student_code=${encodeURIComponent(
          check.studentCode
        )}`,
        {
          method: "GET",
          cache: "no-store",
        }
      );

      let data: unknown = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }

      if (!res.ok) {
        const detail =
          data && typeof data === "object" && "detail" in data
            ? String((data as { detail: unknown }).detail)
            : undefined;
        setLookupError(formatFeedbackError(res.status, detail));
        if (
          (DEMO_STUDENT_CODES as readonly string[]).includes(check.studentCode) &&
          (res.status === 403 || res.status === 404)
        ) {
          setDemoEligibility((prev) => ({
            ...prev,
            [check.studentCode]: { status: "ready", eligibleCount: 0 },
          }));
        }
        return;
      }

      const payload = data as EligibleSessionsResponse;
      const eligibleSessions = Array.isArray(payload.sessions)
        ? payload.sessions
        : [];

      if ((DEMO_STUDENT_CODES as readonly string[]).includes(payload.student_code)) {
        setDemoEligibility((prev) => ({
          ...prev,
          [payload.student_code]: {
            status: "ready",
            eligibleCount: eligibleSessions.length,
          },
        }));
      }

      if (eligibleSessions.length === 0) {
        setEmptyEligibilityCode(payload.student_code);
        return;
      }

      setActiveStudentCode(payload.student_code);
      setSessions(eligibleSessions);
    } catch {
      setLookupError(
        "Unable to reach the server right now. Please check your connection and try again."
      );
    } finally {
      setLookupLoading(false);
    }
  }

  async function handleLookupSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await performLookup(studentCodeInput);
  }

  function handleResetStudent() {
    setActiveStudentCode(null);
    setSessions([]);
    setSelectedSessionId(null);
    setDrafts({});
    setDishErrors({});
    setLookupError(null);
    setEmptyEligibilityCode(null);
    setLastConfirmation(null);
    setStudentCodeInput("");
  }

  function handleSelectSession(sessionId: number) {
    setSelectedSessionId(sessionId);
    setDrafts({});
    setDishErrors({});
    setLastConfirmation(null);
  }

  function updateDraft(menuItemId: number, patch: Partial<DishDraft>) {
    setDrafts((prev) => {
      const current = prev[menuItemId] ?? { rating: null, comment: "" };
      return {
        ...prev,
        [menuItemId]: { ...current, ...patch },
      };
    });
    setDishErrors((prev) => {
      if (!(menuItemId in prev)) return prev;
      const next = { ...prev };
      delete next[menuItemId];
      return next;
    });
  }

  async function handleDishSubmit(menuItemId: number, dishName: string) {
    if (!activeStudentCode || !selectedSession || submittingDishId !== null) {
      return;
    }

    const draft = drafts[menuItemId] ?? { rating: null, comment: "" };
    const validation = validateFeedbackSubmission({
      studentCode: activeStudentCode,
      sessionId: selectedSession.session_id,
      menuItemId,
      rating: draft.rating,
      comment: draft.comment,
    });

    if (!validation.ok) {
      setDishErrors((prev) => ({ ...prev, [menuItemId]: validation.error }));
      return;
    }

    setSubmittingDishId(menuItemId);
    setLastConfirmation(null);
    setDishErrors((prev) => {
      const next = { ...prev };
      delete next[menuItemId];
      return next;
    });

    try {
      const res = await fetch("/api/public/feedback", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(validation.payload),
      });

      let data: unknown = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }

      if (!res.ok) {
        const detail =
          data && typeof data === "object" && "detail" in data
            ? String((data as { detail: unknown }).detail)
            : undefined;
        if (res.status === 409) {
          setSessions((prev) =>
            markDishSubmitted(prev, selectedSession.session_id, menuItemId)
          );
        }
        setDishErrors((prev) => ({
          ...prev,
          [menuItemId]: formatFeedbackError(res.status, detail),
        }));
        return;
      }

      const confirmed = data as FeedbackPublicResponse;
      setSessions((prev) =>
        markDishSubmitted(prev, selectedSession.session_id, menuItemId)
      );
      setLastConfirmation({ dishName, response: confirmed });
    } catch {
      setDishErrors((prev) => ({
        ...prev,
        [menuItemId]:
          "Network error while submitting feedback. Please try again.",
      }));
    } finally {
      setSubmittingDishId(null);
    }
  }

  // Active step: 1 (Identify), 2 (Select Meal Session), 3 (Rate Dishes)
  const activeStep = !activeStudentCode || sessions.length === 0 ? 1 : !selectedSession ? 2 : 3;

  return (
    <div className="mq-sunset-theme min-h-screen bg-[#FFF8F2] text-[#2A0E00]">
      {/* Centered Solid Header */}
      <div className="mx-auto max-w-2xl px-4 pt-4 sm:px-6 sm:pt-6">
        <header className="flex items-center justify-between rounded-2xl border border-[#F1D8C2] bg-white px-5 py-3.5 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FF6A00] text-[#2A0E00] shadow-xs">
              <span className="font-bold text-base tracking-wide">M</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-base text-[#2A0E00]">
                  MessIQ
                </span>
                <span className="text-xs font-medium text-[#A63A00]">
                  Student Feedback
                </span>
              </div>
              <p className="text-xs text-[#735C4E]">
                Daily Meal Feedback & Taste Survey
              </p>
            </div>
          </div>
          {hasStartedFeedback && (
            <button
              type="button"
              onClick={() => setHasStartedFeedback(false)}
              className="shrink-0 rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-1.5 text-xs font-medium text-[#735C4E] transition hover:border-[#FFB36B] hover:text-[#2A0E00] cursor-pointer"
            >
              Overview
            </button>
          )}
        </header>
      </div>

      {/* Main Container */}
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-5 sm:px-6 sm:py-6">
        {!hasStartedFeedback ? (
          <section
            aria-labelledby="feedback-intro-heading"
            className="rounded-2xl border border-[#F1D8C2] bg-white p-6 sm:p-8 shadow-sm"
          >
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#A63A00]">
                Official Hostel Mess Portal
              </p>
              <h1
                id="feedback-intro-heading"
                className="mt-2 text-2xl sm:text-[26px] font-bold tracking-tight text-[#2A0E00]"
              >
                MessIQ — Hostel Mess Feedback
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-[#735C4E]">
                This is the official feedback interface for the hostel mess. Share your experience on meals you have attended so the mess management team can monitor food quality, understand student satisfaction, and identify dishes or services that need improvement.
              </p>
            </div>

            <div className="mt-6">
              <button
                type="button"
                onClick={() => setHasStartedFeedback(true)}
                className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-[#FF6A00] px-6 py-3 text-sm font-semibold text-[#2A0E00] shadow-xs transition hover:bg-[#E85E00] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00] cursor-pointer"
              >
                <span>Give Feedback</span>
                <span aria-hidden="true">→</span>
              </button>
            </div>

            <div className="mt-7 grid gap-3 sm:grid-cols-3 border-t border-[#F1D8C2] pt-6">
              <div className="rounded-xl border border-[#F1D8C2] bg-[#FFF8F2] p-4">
                <p className="font-mono text-[11px] font-semibold text-[#A63A00]">
                  01 · Verify Attendance
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-[#735C4E]">
                  Your student code is checked against recorded meal check-ins within the 48-hour feedback window.
                </p>
              </div>
              <div className="rounded-xl border border-[#F1D8C2] bg-[#FFF8F2] p-4">
                <p className="font-mono text-[11px] font-semibold text-[#A63A00]">
                  02 · Select Attended Meal
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-[#735C4E]">
                  Choose from the recent breakfast, lunch, or dinner sessions where your attendance was recorded.
                </p>
              </div>
              <div className="rounded-xl border border-[#F1D8C2] bg-[#FFF8F2] p-4">
                <p className="font-mono text-[11px] font-semibold text-[#A63A00]">
                  03 · Rate Individual Dishes
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-[#735C4E]">
                  Score each dish from 1 to 5 stars and optionally add comments on taste, seasoning, or portions.
                </p>
              </div>
            </div>

            <div className="mt-5 rounded-xl border border-[#F1D8C2] bg-[#FFF8F2] p-4">
              <h2 className="text-xs font-semibold text-[#2A0E00]">
                How to Access This Feedback Page
              </h2>
              <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-[#735C4E]">
                <li>
                  • Scan the QR code displayed at the hostel mess dining hall to open this page on your phone.
                </li>
                <li>
                  • Or open the direct feedback link shared by the hostel mess administration.
                </li>
              </ul>
            </div>
          </section>
        ) : (
          <>
        {/* Progress Stepper with Clear Active Highlighting */}
        <div className="rounded-2xl border border-[#F1D8C2] bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            {/* Step 1 indicator */}
            <div className="flex items-center gap-2">
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-full font-mono text-xs font-bold transition ${activeStep === 1
                  ? "bg-[#FF6A00] text-[#2A0E00] ring-4 ring-[#FF6A00]/20 shadow-xs"
                  : activeStep > 1
                    ? "border border-[#FFB36B] bg-[#FFE2C2] text-[#A63A00]"
                    : "border border-[#F1D8C2] bg-[#FFF8F2] text-[#735C4E]"
                  }`}
              >
                {activeStep > 1 ? "✓" : "1"}
              </span>
              <span
                className={`text-xs font-semibold ${activeStep === 1
                  ? "text-[#A63A00] font-bold"
                  : activeStep > 1
                    ? "text-[#2A0E00]"
                    : "text-[#735C4E]"
                  }`}
              >
                1. Identify
              </span>
            </div>

            <div
              className={`h-0.5 flex-1 mx-2 sm:mx-4 transition-colors ${activeStep > 1 ? "bg-[#FF6A00]" : "bg-[#F1D8C2]"
                }`}
            />

            {/* Step 2 indicator */}
            <div className="flex items-center gap-2">
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-full font-mono text-xs font-bold transition ${activeStep === 2
                  ? "bg-[#FF6A00] text-[#2A0E00] ring-4 ring-[#FF6A00]/20 shadow-xs"
                  : activeStep > 2
                    ? "border border-[#FFB36B] bg-[#FFE2C2] text-[#A63A00]"
                    : "border border-[#F1D8C2] bg-[#FFF8F2] text-[#735C4E]"
                  }`}
              >
                {activeStep > 2 ? "✓" : "2"}
              </span>
              <span
                className={`text-xs font-semibold ${activeStep === 2
                  ? "text-[#A63A00] font-bold"
                  : activeStep > 2
                    ? "text-[#2A0E00]"
                    : "text-[#735C4E]"
                  }`}
              >
                2. Select Meal
              </span>
            </div>

            <div
              className={`h-0.5 flex-1 mx-2 sm:mx-4 transition-colors ${activeStep > 2 ? "bg-[#FF6A00]" : "bg-[#F1D8C2]"
                }`}
            />

            {/* Step 3 indicator */}
            <div className="flex items-center gap-2">
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-full font-mono text-xs font-bold transition ${activeStep === 3
                  ? "bg-[#FF6A00] text-[#2A0E00] ring-4 ring-[#FF6A00]/20 shadow-xs"
                  : "border border-[#F1D8C2] bg-[#FFF8F2] text-[#735C4E]"
                  }`}
              >
                3
              </span>
              <span
                className={`text-xs font-semibold ${activeStep === 3
                  ? "text-[#A63A00] font-bold"
                  : "text-[#735C4E]"
                  }`}
              >
                3. Rate Dishes
              </span>
            </div>
          </div>
        </div>

        {/* STEP 1: Student Code Identification */}
        {activeStep === 1 ? (
          /* STEP 1 ACTIVE: Full Form */
          <section
            aria-labelledby="student-id-heading"
            className="rounded-2xl border border-[#F1D8C2] bg-white p-5 sm:p-6 shadow-sm"
          >
            <div>
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#A63A00]">
                Step 1 of 3 · Verification
              </span>
              <h2
                id="student-id-heading"
                className="mt-1 font-bold text-lg text-[#2A0E00]"
              >
                Enter Your Student Code
              </h2>
              <p className="mt-1 text-xs text-[#735C4E]">
                Feedback is linked to your hostel RFID attendance check-in within the last 48 hours.
              </p>
            </div>

            {/* Quick Demo Chips */}
            <div className="mt-4 rounded-xl border border-[#F1D8C2] bg-[#FFF8F2] p-3.5">
              <p className="text-[11px] font-semibold text-[#2A0E00]">
                Quick Demo Accounts (Instant Test):
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {DEMO_STUDENT_CODES.map((code) => {
                  const state = demoEligibility[code];
                  const hasEligible =
                    state?.status === "ready" && state.eligibleCount > 0;
                  const label = formatDemoEligibilityLabel(state);
                  return (
                    <button
                      key={code}
                      type="button"
                      disabled={lookupLoading}
                      onClick={() => {
                        setStudentCodeInput(code);
                        void performLookup(code);
                      }}
                      className={`group inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-xs transition disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer ${
                        hasEligible
                          ? "border-[#FFB36B] bg-[#FFE2C2] font-bold text-[#A63A00] hover:bg-[#FF6A00] hover:text-[#2A0E00]"
                          : "border-[#F1D8C2] bg-white font-semibold text-[#2A0E00] hover:border-[#FFB36B] hover:bg-[#FFF8F2]"
                      }`}
                    >
                      <span>{code}</span>
                      <span
                        className={`text-[10px] font-medium ${
                          hasEligible
                            ? "text-[#A63A00] group-hover:text-[#2A0E00]/80"
                            : "text-[#735C4E]"
                        }`}
                      >
                        {label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <form
              onSubmit={handleLookupSubmit}
              className="mt-4 flex flex-col gap-2.5 sm:flex-row"
            >
              <label htmlFor="student-code-input" className="sr-only">
                Student Code
              </label>
              <input
                id="student-code-input"
                type="text"
                value={studentCodeInput}
                onChange={(e) => setStudentCodeInput(e.target.value)}
                placeholder="e.g. SYN0001"
                maxLength={50}
                autoComplete="off"
                disabled={lookupLoading}
                className="w-full rounded-xl border border-[#F1D8C2] bg-[#FFF8F2] px-3.5 py-2.5 font-mono text-sm text-[#2A0E00] placeholder:text-[#735C4E]/60 focus:border-[#FF6A00] focus:bg-[#FFF8F2] focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/20"
              />
              <button
                type="submit"
                disabled={lookupLoading}
                className="inline-flex shrink-0 items-center justify-center rounded-xl bg-[#FF6A00] px-5 py-2.5 text-sm font-semibold text-[#2A0E00] shadow-xs transition hover:bg-[#E85E00] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
              >
                {lookupLoading ? "Verifying..." : "Find My Meals"}
              </button>
            </form>

            {lookupError && (
              <div
                role="alert"
                className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
              >
                {lookupError}
              </div>
            )}

            {emptyEligibilityCode && (
              <div
                role="status"
                className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-[#2A0E00]"
              >
                <div className="flex items-center gap-2.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#FF6A00] text-[#2A0E00] font-bold text-xs">
                    !
                  </span>
                  <p className="font-bold text-sm text-[#2A0E00]">
                    No eligible meal sessions found for {emptyEligibilityCode}
                  </p>
                </div>
                <p className="mt-2 text-[#735C4E] leading-relaxed">
                  Under institutional policy, feedback can only be submitted for meals attended within the last 48 hours with a verified check-in. This student has no eligible sessions in this window and cannot proceed to meal selection.
                </p>
              </div>
            )}

            <p className="mt-4 text-[11px] leading-relaxed text-[#735C4E]">
              Privacy Guarantee: Student-code verification only queries active hostel enrolment and eligible RFID check-in timestamps. No contact information, RFID card UID, or peer feedback is ever exposed.
            </p>
          </section>
        ) : (
          /* STEP 1 COMPACT: Completed Summary */
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#F1D8C2] bg-white px-5 py-3.5 shadow-sm">
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#FFB36B] bg-[#FFE2C2]/65 font-mono text-xs font-bold text-[#A63A00]">
                ✓
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-sm text-[#2A0E00]">
                    Verified Student:
                  </span>
                  <span className="rounded-md border border-[#FFB36B] bg-[#FFF8F2] px-2 py-0.5 font-mono text-xs font-bold text-[#A63A00]">
                    {activeStudentCode}
                  </span>
                </div>
                <p className="text-[11px] text-[#735C4E]">
                  RFID check-in verified · Hostel Resident
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleResetStudent}
              className="shrink-0 rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-1.5 text-xs font-semibold text-[#2A0E00] transition hover:border-[#FFB36B] hover:bg-[#FFF8F2] cursor-pointer"
            >
              Switch Student
            </button>
          </div>
        )}

        {/* STEP 2: Choose Meal Session */}
        {activeStep === 1 ? (
          /* STEP 2 COLLAPSED PREVIEW (Locked) */
          <div className="flex items-center justify-between rounded-2xl border border-dashed border-[#F1D8C2] bg-[#FFF8F2]/70 px-5 py-4 text-[#735C4E]">
            <div className="flex items-center gap-3">
              <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[#F1D8C2] bg-white font-mono text-xs font-bold text-[#735C4E]">
                2
              </span>
              <div>
                <p className="font-semibold text-xs text-[#2A0E00]/80">
                  Step 2: Choose Meal Session
                </p>
                <p className="text-[11px] text-[#735C4E]">
                  Enter student code above to discover attended meals
                </p>
              </div>
            </div>
            <span className="font-mono text-[11px] text-[#735C4E]">Locked</span>
          </div>
        ) : activeStep === 2 ? (
          /* STEP 2 ACTIVE: Expanded Selection */
          <section
            aria-labelledby="session-select-heading"
            className="rounded-2xl border border-[#F1D8C2] bg-white p-5 sm:p-6 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <div>
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#A63A00]">
                  Step 2 of 3 · Meal Selection
                </span>
                <h2
                  id="session-select-heading"
                  className="mt-1 font-bold text-lg text-[#2A0E00]"
                >
                  Choose Attended Meal Session
                </h2>
              </div>
            </div>

            <p className="mt-1 text-xs text-[#735C4E]">
              Eligible sessions within the 48-hour feedback window where attendance was recorded for{" "}
              <span className="font-mono font-bold text-[#A63A00]">
                {activeStudentCode}
              </span>
              :
            </p>

            {sessions.length === 0 ? (
              <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-5 text-xs text-[#2A0E00]">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#FF6A00] text-[#2A0E00] font-bold text-xs">
                    !
                  </span>
                  <p className="font-bold text-sm text-[#2A0E00]">
                    No eligible meal sessions found for {activeStudentCode}
                  </p>
                </div>
                <p className="mt-2 text-[#735C4E] leading-relaxed">
                  Under institutional policy, feedback can only be submitted for meals attended within the last 48 hours with a verified RFID card swipe. This student has no recorded check-ins during this period.
                </p>
                <div className="mt-4 border-t border-amber-500/25 pt-3">
                  <p className="font-medium text-[#2A0E00]">Want to test feedback submission?</p>
                  <button
                    type="button"
                    onClick={() => {
                      setStudentCodeInput("SYN0001");
                      performLookup("SYN0001");
                    }}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-[#FF6A00] px-3.5 py-2 text-xs font-semibold text-[#2A0E00] shadow-xs transition hover:bg-[#E85E00] cursor-pointer"
                  >
                    <span>Test with SYN0001 (Has Attended Meal)</span>
                    <span>→</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {sessions.map((session) => {
                  const isSelected = session.session_id === selectedSessionId;
                  const ratedCount = session.dishes.filter(
                    (d) => d.already_submitted
                  ).length;
                  return (
                    <button
                      key={session.session_id}
                      type="button"
                      onClick={() => handleSelectSession(session.session_id)}
                      aria-pressed={isSelected}
                      className={`group flex flex-col justify-between rounded-xl border p-4 text-left transition cursor-pointer ${isSelected
                        ? "border-2 border-[#FF6A00] bg-[#FFF8F2] shadow-xs"
                        : "border-[#F1D8C2] bg-[#FFF8F2] hover:border-[#FF6A00]/60 hover:bg-[#FFF8F2]"
                        }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-base text-[#2A0E00] group-hover:text-[#A63A00] transition-colors">
                            {formatMealType(session.meal_type)}
                          </span>
                          <span className="font-mono text-xs font-semibold text-[#735C4E]">
                            {session.session_date}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#735C4E]">
                          {formatTimeRange(session.start_time, session.end_time)}
                        </p>
                      </div>

                      <div className="mt-3 flex items-center justify-between border-t border-[#F1D8C2] pt-2 text-[11px]">
                        <span className="font-mono text-[#A63A00] font-semibold">
                          {session.dishes.length} dish{session.dishes.length === 1 ? "" : "es"} scheduled
                        </span>
                        <span className="font-mono font-medium text-[#735C4E]">
                          {ratedCount}/{session.dishes.length} rated
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        ) : (
          /* STEP 2 COMPACT: Completed Summary */
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#F1D8C2] bg-white px-5 py-3.5 shadow-sm">
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#FF6A00] text-[#2A0E00] font-mono text-xs font-bold">
                ✓
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-sm text-[#2A0E00]">
                    Selected Session:
                  </span>
                  <span className="font-mono text-xs font-semibold text-[#A63A00]">
                    {selectedSession ? formatMealType(selectedSession.meal_type) : ""} · {selectedSession?.session_date}
                  </span>
                </div>
                <p className="text-[11px] text-[#735C4E]">
                  {selectedSession ? formatTimeRange(selectedSession.start_time, selectedSession.end_time) : ""} · {selectedSession?.dishes.length} dishes scheduled
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSelectedSessionId(null)}
              className="shrink-0 rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-1.5 text-xs font-semibold text-[#2A0E00] transition hover:border-[#FFB36B] hover:bg-[#FFF8F2] cursor-pointer"
            >
              Change Meal
            </button>
          </div>
        )}

        {/* Confirmation Banner */}
        {lastConfirmation && (
          <div
            role="status"
            className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900 shadow-sm"
          >
            <div className="flex items-center gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-[#2A0E00] font-bold">
                ✓
              </span>
              <p className="font-bold text-sm text-[#2A0E00]">
                Feedback submitted for {lastConfirmation.dishName} ({lastConfirmation.response.rating}/5 stars).
              </p>
            </div>
            <p className="mt-1.5 text-[#735C4E]">
              Thank you! Your feedback helps kitchen staff adjust seasoning, portioning, and preparation targets.
            </p>
          </div>
        )}

        {/* STEP 3: Dish Feedback Form */}
        {activeStep < 3 ? (
          /* STEP 3 COLLAPSED PREVIEW (Locked) */
          <div className="flex items-center justify-between rounded-2xl border border-dashed border-[#F1D8C2] bg-[#FFF8F2]/70 px-5 py-4 text-[#735C4E]">
            <div className="flex items-center gap-3">
              <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[#F1D8C2] bg-white font-mono text-xs font-bold text-[#735C4E]">
                3
              </span>
              <div>
                <p className="font-semibold text-xs text-[#2A0E00]/80">
                  Step 3: Rate Dishes
                </p>
                <p className="text-[11px] text-[#735C4E]">
                  Choose a meal session above to rate scheduled dishes
                </p>
              </div>
            </div>
            <span className="font-mono text-[11px] text-[#735C4E]">Locked</span>
          </div>
        ) : (
          /* STEP 3 ACTIVE: Expanded Dish Cards */
          <section
            aria-labelledby="dish-feedback-heading"
            className="rounded-2xl border border-[#F1D8C2] bg-white p-5 sm:p-6 shadow-sm"
          >
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#A63A00]">
              Step 3 of 3 · Dish Ratings
            </span>
            <h2
              id="dish-feedback-heading"
              className="mt-1 font-bold text-lg text-[#2A0E00]"
            >
              Rate Dishes — {selectedSession ? formatMealType(selectedSession.meal_type) : ""} ({selectedSession?.session_date})
            </h2>

            <div className="mt-3 rounded-xl border border-[#F1D8C2] bg-[#FFF8F2] p-3 text-xs text-[#735C4E]">
              <span className="font-semibold text-[#2A0E00]">
                Rating Scale:
              </span>{" "}
              1 = Poor · 2 = Fair · 3 = Good · 4 = Very Good · 5 = Excellent. Comments are optional (max {MAX_FEEDBACK_COMMENT_LENGTH} characters).
            </div>

            {selectedSession && selectedSession.dishes.length === 0 ? (
              <p className="mt-4 rounded-xl border border-[#F1D8C2] bg-[#FFF8F2] p-4 text-xs text-[#735C4E]">
                No dishes are scheduled for this meal session.
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                {selectedSession?.dishes.map((dish) => {
                  const draft = drafts[dish.menu_item_id] ?? {
                    rating: null,
                    comment: "",
                  };
                  const isSubmitting = submittingDishId === dish.menu_item_id;
                  const errorMsg = dishErrors[dish.menu_item_id];

                  return (
                    <article
                      key={dish.menu_item_id}
                      className="rounded-xl border border-[#F1D8C2] bg-[#FFF8F2] p-4 sm:p-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h3 className="font-bold text-base text-[#2A0E00]">
                            {dish.name}
                          </h3>
                          <span className="text-xs font-medium capitalize text-[#735C4E]">
                            {dish.category}
                          </span>
                        </div>
                        {dish.already_submitted && (
                          <span className="text-xs font-semibold text-emerald-700">
                            Submitted ✓
                          </span>
                        )}
                      </div>

                      {dish.already_submitted ? (
                        <p className="mt-3 text-xs text-[#735C4E]">
                          Your feedback for this dish has been recorded. Thank you for helping improve hostel meals!
                        </p>
                      ) : (
                        <div className="mt-4 space-y-3.5">
                          {/* Star Rating Selectors */}
                          <div>
                            <div className="flex items-center justify-between">
                              <p className="text-xs font-semibold text-[#2A0E00]">
                                Your Rating
                              </p>
                              {draft.rating ? (
                                <span className="font-mono text-xs font-bold text-[#A63A00]">
                                  {draft.rating}/5 — {RATING_SCALE_LABELS[draft.rating]}
                                </span>
                              ) : (
                                <span className="text-[11px] font-medium text-rose-700">(required)</span>
                              )}
                            </div>

                            <div
                              role="group"
                              aria-label={`Rate ${dish.name} from 1 to 5 stars`}
                              className="mt-2 flex flex-wrap gap-2"
                            >
                              {[1, 2, 3, 4, 5].map((star) => {
                                const active = (draft.rating ?? 0) >= star;
                                const isCurrent = draft.rating === star;
                                return (
                                  <button
                                    key={star}
                                    type="button"
                                    disabled={isSubmitting}
                                    onClick={() =>
                                      updateDraft(dish.menu_item_id, {
                                        rating: star,
                                      })
                                    }
                                    aria-label={`${star} star${star === 1 ? "" : "s"
                                      } - ${RATING_SCALE_LABELS[star]}`}
                                    aria-pressed={isCurrent}
                                    className={`flex h-11 flex-1 min-w-[54px] sm:flex-none sm:min-w-14 items-center justify-center rounded-xl border text-sm font-bold transition cursor-pointer ${active
                                      ? "border-[#FF6A00] bg-[#FF6A00] text-[#2A0E00] shadow-xs"
                                      : "border-[#F1D8C2] bg-white text-[#735C4E] hover:border-[#FF6A00]/60 hover:text-[#2A0E00]"
                                      }`}
                                  >
                                    ★ {star}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Optional Comment Input */}
                          <div>
                            <div className="flex items-center justify-between">
                              <label
                                htmlFor={`comment-${dish.menu_item_id}`}
                                className="text-xs font-semibold text-[#2A0E00]"
                              >
                                Optional Comments
                              </label>
                              <span className="font-mono text-[10px] text-[#735C4E]">
                                {draft.comment.length} / {MAX_FEEDBACK_COMMENT_LENGTH}
                              </span>
                            </div>
                            <textarea
                              id={`comment-${dish.menu_item_id}`}
                              rows={2}
                              maxLength={MAX_FEEDBACK_COMMENT_LENGTH}
                              disabled={isSubmitting}
                              value={draft.comment}
                              onChange={(e) =>
                                updateDraft(dish.menu_item_id, {
                                  comment: e.target.value,
                                })
                              }
                              placeholder="Share taste, seasoning, temperature, or portion size..."
                              className="mt-1.5 w-full rounded-xl border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 text-xs text-[#2A0E00] placeholder:text-[#735C4E]/60 focus:border-[#FF6A00] focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/20"
                            />
                          </div>

                          {errorMsg && (
                            <div
                              role="alert"
                              className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800"
                            >
                              {errorMsg}
                            </div>
                          )}

                          <button
                            type="button"
                            disabled={isSubmitting || submittingDishId !== null}
                            onClick={() => handleDishSubmit(dish.menu_item_id, dish.name)}
                            className="inline-flex w-full sm:w-auto items-center justify-center rounded-xl bg-[#FF6A00] px-5 py-2.5 text-xs font-semibold text-[#2A0E00] shadow-xs transition hover:bg-[#E85E00] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
                          >
                            {isSubmitting
                              ? "Submitting..."
                              : `Submit Feedback for ${dish.name}`}
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}
          </>
        )}
      </main>
    </div>
  );
}
