"use client";

import Link from "next/link";
import { useState } from "react";

const NAV_LINKS = [
  { href: "#overview", label: "Overview" },
  { href: "#capabilities", label: "Capabilities" },
  { href: "#how-it-works", label: "How It Works" },
];

const CAPABILITIES = [
  {
    index: "01",
    title: "Meal Attendance & Exception Reconciliation",
    problem: "Replaces manual meal registers",
    detail:
      "Import RFID swipe batches, record manual check-ins when cards fail, and resolve duplicate or unmapped swipe exceptions with audit logging.",
  },
  {
    index: "02",
    title: "Attendance-Verified Student Feedback",
    problem: "Eliminates unverified, noisy surveys",
    detail:
      "Students verify their student code against recorded check-ins within the 48-hour window and submit 1–5 star dish ratings with optional comments.",
  },
  {
    index: "03",
    title: "Food Production & Leftover Monitoring",
    problem: "Brings visibility to daily kitchen waste",
    detail:
      "Log prepared and leftover quantities per scheduled dish with strict unit separation across kg, liters, and portions.",
  },
  {
    index: "04",
    title: "Procurement Ledger Tracking",
    problem: "Connects ingredient spend to kitchen operations",
    detail:
      "Track ingredient purchases, unit costs, supplier records, and invoice dates in one structured kitchen procurement log.",
  },
  {
    index: "05",
    title: "Operational Analytics & Reporting",
    problem: "Surfaces trends across meals and dishes",
    detail:
      "Inspect attendance patterns, meal-wise waste percentages, dish sentiment scores, and procurement spend over 7-day or 30-day windows.",
  },
  {
    index: "06",
    title: "Explainable Preparation Recommendations",
    problem: "Reduces guesswork in batch sizing",
    detail:
      "Generate dish-level preparation targets grounded in historical attendance, consumption, and leftover records.",
  },
];

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Meal check-in",
    detail: "Attendance is recorded via imported RFID swipe events or manual staff entry.",
  },
  {
    step: "02",
    title: "Eligibility check",
    detail: "Verified check-ins within the 48-hour window unlock eligible meal sessions.",
  },
  {
    step: "03",
    title: "Dish-level feedback",
    detail: "Students rate individual dishes from 1 to 5 stars and add optional comments.",
  },
  {
    step: "04",
    title: "Kitchen operations",
    detail: "Mess staff reconcile exceptions, log production & leftovers, and track purchases.",
  },
  {
    step: "05",
    title: "Prep recommendations",
    detail: "Historical attendance, waste, and ratings inform analytics and batch planning.",
  },
];

export default function LandingPage() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="mq-sunset-theme min-h-screen bg-[#FFF8F2] text-[#2A0E00] font-sans">
      {/* Navigation */}
      <header className="sticky top-0 z-30 border-b border-[#F1D8C2] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-[#FF6A00] font-bold text-sm text-white">
              M
            </span>
            <div className="leading-tight">
              <span className="text-base font-bold tracking-tight text-[#2A0E00]">
                MessIQ
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-8 md:flex" aria-label="Primary">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="text-sm font-medium text-[#735C4E] transition-colors hover:text-[#2A0E00]"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="hidden items-center gap-3 md:flex">
            <a
              href="#portals"
              className="rounded-md bg-[#FF6A00] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#E85E00]"
            >
              Access Portal
            </a>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-label="Toggle navigation menu"
            className="flex h-9 w-9 items-center justify-center rounded-md border border-[#F1D8C2] bg-white text-[#2A0E00] md:hidden"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.75">
              {mobileMenuOpen ? (
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
              )}
            </svg>
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-[#F1D8C2] bg-white px-4 py-4 md:hidden">
            <nav className="flex flex-col gap-3" aria-label="Mobile navigation">
              {NAV_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="text-sm font-medium text-[#735C4E] hover:text-[#2A0E00]"
                >
                  {link.label}
                </a>
              ))}
              <a
                href="#portals"
                onClick={() => setMobileMenuOpen(false)}
                className="mt-1 inline-flex items-center justify-center rounded-md bg-[#FF6A00] px-4 py-2.5 text-xs font-semibold text-white"
              >
                Access Portal
              </a>
            </nav>
          </div>
        )}
      </header>

      <main>
        {/* Hero Section */}
        <section id="overview" className="border-b border-[#F1D8C2]">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-12 lg:items-center lg:gap-12 lg:px-8">
            <div className="lg:col-span-6">
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[#A63A00]">
                Hostel Mess Management &amp; Food Intelligence
              </p>
              <h1 className="mt-3 text-3xl font-bold tracking-tight text-[#2A0E00] sm:text-5xl sm:leading-[1.1]">
                Smarter Mess Management. Better Campus Dining.
              </h1>
              <p className="mt-5 text-base leading-relaxed text-[#735C4E]">
                MessIQ brings hostel mess operations together — from meal attendance and attendance-verified student feedback to food production, procurement, and actionable analytics.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <a
                  href="#portals"
                  className="inline-flex items-center justify-center rounded-md bg-[#FF6A00] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#E85E00]"
                >
                  Explore Portals
                </a>
                <a
                  href="#capabilities"
                  className="inline-flex items-center justify-center rounded-md border border-[#F1D8C2] bg-white px-5 py-3 text-sm font-semibold text-[#2A0E00] transition-colors hover:border-[#FF6A00]/50 hover:bg-[#FFF8F2]"
                >
                  Discover Capabilities
                </a>
              </div>
            </div>

            {/* Authentic MessIQ Product Preview */}
            <div className="lg:col-span-6">
              <div className="overflow-hidden rounded-xl border border-[#F1D8C2] bg-white shadow-xl">
                {/* Preview Top Bar */}
                <div className="flex items-center justify-between border-b border-[#F1D8C2] bg-[#FFF8F2] px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-6 w-6 items-center justify-center rounded bg-[#FF6A00] text-[11px] font-bold text-white">
                      M
                    </span>
                    <span className="text-xs font-semibold text-[#2A0E00]">
                      Kitchen Operations Desk
                    </span>
                  </div>
                  <span className="font-mono text-[10px] text-[#735C4E]">
                    Illustrative Preview · Not Live Data
                  </span>
                </div>

                {/* Preview Body */}
                <div className="grid sm:grid-cols-12">
                  {/* Mini Sidebar Rail */}
                  <div className="hidden border-r border-[#F1D8C2] bg-[#FFF8F2] p-3 sm:col-span-4 sm:block">
                    <p className="font-mono text-[10px] uppercase tracking-wider text-[#735C4E]">
                      Operations
                    </p>
                    <ul className="mt-2.5 space-y-1 text-xs">
                      <li className="rounded bg-[#FFE2C2] px-2.5 py-1.5 font-medium text-[#A63A00]">
                        Overview
                      </li>
                      <li className="px-2.5 py-1.5 text-[#735C4E]">
                        Attendance &amp; Swipes
                      </li>
                      <li className="px-2.5 py-1.5 text-[#735C4E]">
                        Production &amp; Leftovers
                      </li>
                      <li className="px-2.5 py-1.5 text-[#735C4E]">
                        Student Feedback
                      </li>
                      <li className="px-2.5 py-1.5 text-[#735C4E]">
                        Procurement
                      </li>
                    </ul>
                  </div>

                  {/* Preview Workspace */}
                  <div className="space-y-3 p-4 sm:col-span-8">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] p-3">
                        <p className="font-mono text-[10px] uppercase text-[#735C4E]">
                          Attendance
                        </p>
                        <p className="mt-1 font-mono text-sm font-bold text-[#2A0E00]">
                          Reconciled
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#A63A00]">
                          Swipes &amp; exceptions
                        </p>
                      </div>
                      <div className="rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] p-3">
                        <p className="font-mono text-[10px] uppercase text-[#735C4E]">
                          Leftovers
                        </p>
                        <p className="mt-1 font-mono text-sm font-bold text-[#2A0E00]">
                          Unit-Safe
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#735C4E]">
                          kg · liters · portions
                        </p>
                      </div>
                    </div>

                    <div className="rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] p-3">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-[#2A0E00]">
                          Meal Session Pipeline
                        </span>
                        <span className="font-mono text-[#A63A00]">
                          48h Feedback Window
                        </span>
                      </div>
                      <div className="mt-2.5 space-y-2 text-xs">
                        <div className="flex items-center justify-between border-b border-[#F1D8C2] pb-1.5">
                          <span className="text-[#2A0E00]">1. Swipe / manual check-in</span>
                          <span className="font-mono text-[11px] text-[#735C4E]">Verified</span>
                        </div>
                        <div className="flex items-center justify-between border-b border-[#F1D8C2] pb-1.5">
                          <span className="text-[#2A0E00]">2. Dish production logged</span>
                          <span className="font-mono text-[11px] text-[#735C4E]">Per dish</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-[#2A0E00]">3. Student dish ratings</span>
                          <span className="font-mono text-[11px] text-[#A63A00]">1–5 ★</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities & Operational Problems Solved (Editorial Ruled Layout) */}
        <section id="capabilities" className="border-b border-[#F1D8C2] bg-[#FFE2C2]/30">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
            <div className="grid gap-10 lg:grid-cols-12 lg:gap-12">
              <div className="lg:col-span-4">
                <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[#A63A00]">
                  Core Capabilities
                </p>
                <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#2A0E00] sm:text-3xl">
                  Built for real hostel mess operations
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[#735C4E]">
                  Instead of fragmented registers and unverified surveys, MessIQ connects attendance, production, procurement, and student feedback in one operational record.
                </p>
              </div>

              <div className="divide-y divide-[#F1D8C2] border-t border-b border-[#F1D8C2] lg:col-span-8">
                {CAPABILITIES.map((item) => (
                  <div
                    key={item.index}
                    className="grid gap-3 py-5 sm:grid-cols-12 sm:items-start sm:gap-6"
                  >
                    <div className="sm:col-span-5">
                      <div className="flex items-baseline gap-2.5">
                        <span className="font-mono text-xs font-semibold text-[#A63A00]">
                          {item.index}
                        </span>
                        <h3 className="text-sm font-semibold text-[#2A0E00]">
                          {item.title}
                        </h3>
                      </div>
                      <p className="mt-1 pl-6 text-xs text-[#735C4E]">
                        {item.problem}
                      </p>
                    </div>
                    <p className="text-sm leading-relaxed text-[#735C4E] sm:col-span-7">
                      {item.detail}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="border-b border-[#F1D8C2]">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
            <div className="max-w-2xl">
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[#A63A00]">
                How It Works
              </p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#2A0E00] sm:text-3xl">
                From meal check-in to preparation planning
              </h2>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-5">
              {WORKFLOW_STEPS.map((item) => (
                <div
                  key={item.step}
                  className="border-t-2 border-[#F1D8C2] pt-4 transition-colors hover:border-[#FF6A00]"
                >
                  <span className="font-mono text-xs font-bold text-[#A63A00]">
                    {item.step}
                  </span>
                  <h3 className="mt-2 text-sm font-semibold text-[#2A0E00]">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#735C4E]">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Portal Access Section (Mess Staff & Student Feedback ONLY) */}
        <section id="portals" className="border-b border-[#F1D8C2] bg-[#FFE2C2]/30">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
            <div className="max-w-2xl">
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[#A63A00]">
                Portal Access
              </p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#2A0E00] sm:text-3xl">
                Choose your MessIQ workspace
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#735C4E]">
                Kitchen staff sign in to manage daily mess operations, while hostel residents open the feedback portal to rate attended meals.
              </p>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-2">
              {/* Mess Staff */}
              <article className="flex flex-col justify-between rounded-xl border border-[#F1D8C2] bg-white p-6 sm:p-7 transition-colors hover:border-[#FF6A00]/60">
                <div>
                  <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#735C4E]">
                    Kitchen Operations
                  </p>
                  <h3 className="mt-2 text-xl font-bold text-[#2A0E00]">
                    Mess Staff
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-[#735C4E]">
                    Daily mess operations, attendance, production, procurement, feedback and recommendations.
                  </p>
                </div>
                <div className="mt-7 border-t border-[#F1D8C2] pt-5">
                  <Link
                    href="/mess/login"
                    className="inline-flex w-full items-center justify-center rounded-md border border-[#F1D8C2] bg-[#FFF8F2] px-4 py-2.5 text-sm font-semibold text-[#2A0E00] transition-colors hover:border-[#FF6A00] hover:text-[#FF6A00]"
                  >
                    Staff Login →
                  </Link>
                </div>
              </article>

              {/* Student Feedback */}
              <article className="flex flex-col justify-between rounded-xl border border-[#FF6A00]/60 bg-white p-6 sm:p-7 transition-colors hover:border-[#FF6A00]">
                <div>
                  <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#A63A00]">
                    Hostel Residents
                  </p>
                  <h3 className="mt-2 text-xl font-bold text-[#2A0E00]">
                    Student Feedback
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-[#735C4E]">
                    Attendance-verified meal feedback and dish ratings.
                  </p>
                </div>
                <div className="mt-7 border-t border-[#F1D8C2] pt-5">
                  <Link
                    href="/feedback"
                    className="inline-flex w-full items-center justify-center rounded-md bg-[#FF6A00] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#E85E00]"
                  >
                    Give Feedback →
                  </Link>
                </div>
              </article>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-white">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-12 lg:px-8">
          <div className="md:col-span-6">
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#FF6A00] font-bold text-xs text-white">
                M
              </span>
              <span className="text-sm font-bold text-[#2A0E00]">MessIQ</span>
            </div>
            <p className="mt-3 max-w-md text-xs leading-relaxed text-[#735C4E]">
              Hostel Mess Management &amp; Food Intelligence System for meal attendance, attendance-verified student feedback, food production, procurement, and analytics.
            </p>
          </div>

          <div className="md:col-span-3">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#2A0E00]">
              Navigation
            </p>
            <ul className="mt-3 space-y-2 text-xs text-[#735C4E]">
              {NAV_LINKS.map((link) => (
                <li key={link.href}>
                  <a href={link.href} className="transition-colors hover:text-[#FF6A00]">
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div className="md:col-span-3">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#2A0E00]">
              Portals
            </p>
            <ul className="mt-3 space-y-2 text-xs text-[#735C4E]">
              <li>
                <Link href="/mess/login" className="transition-colors hover:text-[#FF6A00]">
                  Mess Staff Login
                </Link>
              </li>
              <li>
                <Link href="/feedback" className="transition-colors hover:text-[#FF6A00]">
                  Student Feedback
                </Link>
              </li>
            </ul>
          </div>
        </div>
      </footer>
    </div>
  );
}
