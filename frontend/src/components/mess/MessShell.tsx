"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { useMessAuth } from "@/components/mess/MessAuthContext";

interface NavItem {
  href: string;
  label: string;
  description: string;
  exact?: boolean;
  icon: (active: boolean) => React.ReactNode;
}

const MESS_NAV_ITEMS: NavItem[] = [
  {
    href: "/mess",
    label: "Overview",
    description: "Daily kitchen command centre & live meal status",
    exact: true,
    icon: (active) => (
      <svg
        className={`h-4 w-4 shrink-0 transition-colors ${active ? "text-[#A63A00]" : "text-[#5A1F00]"}`}
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth="1.8"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z"
        />
      </svg>
    ),
  },
  {
    href: "/mess/meals",
    label: "Meal Sessions",
    description: "Scheduled meal windows & assigned dishes",
    icon: (active) => (
      <svg
        className={`h-4 w-4 shrink-0 transition-colors ${active ? "text-[#A63A00]" : "text-[#5A1F00]"}`}
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth="1.8"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 9v7.5"
        />
      </svg>
    ),
  },
  {
    href: "/mess/attendance",
    label: "Attendance & Reconciliation",
    description: "RFID swipe verification, manual entry & corrections",
    icon: (active) => (
      <svg
        className={`h-4 w-4 shrink-0 transition-colors ${active ? "text-[#A63A00]" : "text-[#5A1F00]"}`}
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth="1.8"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
        />
      </svg>
    ),
  },
  {
    href: "/mess/production",
    label: "Food Production & Leftovers",
    description: "Log prepared quantities, leftovers & waste %",
    icon: (active) => (
      <svg
        className={`h-4 w-4 shrink-0 transition-colors ${active ? "text-[#A63A00]" : "text-[#5A1F00]"}`}
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth="1.8"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5M10 11.25h4M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z"
        />
      </svg>
    ),
  },
  {
    href: "/mess/feedback",
    label: "Student Feedback",
    description: "Browse dish ratings & student comments",
    icon: (active) => (
      <svg
        className={`h-4 w-4 shrink-0 transition-colors ${active ? "text-[#A63A00]" : "text-[#5A1F00]"}`}
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth="1.8"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z"
        />
      </svg>
    ),
  },
  {
    href: "/mess/procurement",
    label: "Procurement",
    description: "Ingredient purchases, suppliers & cost ledger",
    icon: (active) => (
      <svg
        className={`h-4 w-4 shrink-0 transition-colors ${active ? "text-[#A63A00]" : "text-[#5A1F00]"}`}
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth="1.8"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M2.25 18.75a60.07 60.07 0 0115.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 013 6H2.25m0 0v10.5m0 0a3 3 0 003 3h13.5a3 3 0 003-3V6.75a3 3 0 00-3-3H6.75a3 3 0 00-3 3z"
        />
      </svg>
    ),
  },
  {
    href: "/mess/recommendations",
    label: "Preparation Recommendations",
    description: "Explainable demand forecast & prep targets",
    icon: (active) => (
      <svg
        className={`h-4 w-4 shrink-0 transition-colors ${active ? "text-[#A63A00]" : "text-[#5A1F00]"}`}
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth="1.8"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456zM16.894 20.567L16.5 21.75l-.394-1.183a2.25 2.25 0 00-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 001.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 001.423 1.423l1.183.394-1.183.394a2.25 2.25 0 00-1.423 1.423z"
        />
      </svg>
    ),
  },
  {
    href: "/mess/analytics",
    label: "Analytics & Insights",
    description: "Operational waste, leftovers & shift summaries",
    icon: (active) => (
      <svg
        className={`h-4 w-4 shrink-0 transition-colors ${active ? "text-[#A63A00]" : "text-[#5A1F00]"}`}
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth="1.8"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z"
        />
      </svg>
    ),
  },
];

function QuickJumpDialog({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (href: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const labelId = useId();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const filtered = MESS_NAV_ITEMS.filter((item) =>
    terms.every((t) => `${item.label} ${item.description}`.toLowerCase().includes(t))
  );

  const safeIndex = filtered.length > 0 ? Math.min(activeIndex, filtered.length - 1) : -1;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      dialog.querySelector("input")?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelId}
      onClose={() => {
        setQuery("");
        setActiveIndex(0);
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
      onKeyDown={(e) => {
        if (filtered.length === 0) return;
        if (e.key === "ArrowDown") {
          e.preventDefault();
          setActiveIndex((prev) => (prev + 1) % filtered.length);
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
        } else if (e.key === "Enter" && safeIndex >= 0) {
          const target = filtered[safeIndex];
          if (target) {
            e.preventDefault();
            ref.current?.close();
            onSelect(target.href);
          }
        }
      }}
      className="m-auto w-[min(calc(100%-24px),520px)] rounded-xl border border-[#F1D8C2] bg-white p-0 text-[#2A0E00] shadow-2xl backdrop:bg-[#2A0E00]/35"
    >
      <div className="p-5">
        <div className="flex items-center justify-between gap-3 border-b border-[#F1D8C2] pb-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#FFE2C2] text-[#A63A00]">
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
              </svg>
            </span>
            <h2 id={labelId} className="font-sans text-sm font-bold text-[#2A0E00]">
              Quick Jump across Restaurant & Kitchen Operations
            </h2>
          </div>
          <button
            type="button"
            onClick={() => ref.current?.close()}
            aria-label="Close quick jump"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[#F1D8C2] bg-[#FFF8F2] text-xs text-[#735C4E] transition hover:border-[#FFB36B] hover:text-[#2A0E00] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00]"
          >
            ✕
          </button>
        </div>

        <div className="mt-4">
          <label className="flex items-center gap-2.5 rounded-md border border-[#F1D8C2] bg-[#FFF8F2] px-3.5 py-2 focus-within:border-[#FF6A00] focus-within:ring-2 focus-within:ring-[#FF6A00]/20">
            <svg className="h-4 w-4 shrink-0 text-[#735C4E]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
              }}
              placeholder="Search kitchen desk, attendance, meals, production..."
              aria-label="Filter Kitchen Operations views"
              className="w-full bg-transparent text-sm text-[#2A0E00] placeholder:text-[#735C4E] focus:outline-none"
            />
          </label>
        </div>

        <div className="mt-3.5 max-h-[300px] space-y-1 overflow-y-auto" role="listbox" aria-label="Kitchen views">
          {filtered.map((item, idx) => {
            const isHighlighted = idx === safeIndex;
            return (
              <button
                key={item.href}
                type="button"
                role="option"
                aria-selected={isHighlighted}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => {
                  ref.current?.close();
                  onSelect(item.href);
                }}
                className={`flex w-full items-center gap-3 rounded-md border px-3 py-2 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00] ${isHighlighted
                  ? "border-[#FFB36B] bg-[#FFE2C2]/65 text-[#2A0E00]"
                  : "border-transparent bg-transparent text-[#2A0E00] hover:bg-[#FFF8F2]"
                  }`}
              >
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${isHighlighted ? "bg-[#FF6A00] text-[#2A0E00] [&_svg]:!text-[#2A0E00]" : "bg-[#FFF8F2] text-[#5A1F00]"
                  }`}>
                  {item.icon(isHighlighted)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[#2A0E00]">{item.label}</p>
                  <p className="truncate text-[11px] text-[#735C4E]">{item.description}</p>
                </div>
                <span className={`font-mono text-xs ${isHighlighted ? "text-[#A63A00]" : "text-[#735C4E]"}`}>
                  &rarr;
                </span>
              </button>
            );
          })}
          {filtered.length === 0 && (
            <p className="py-6 text-center text-xs text-[#735C4E]" role="status">
              No matching views found for &ldquo;{query}&rdquo;.
            </p>
          )}
        </div>
        <div className="mt-4 flex items-center justify-between border-t border-[#F1D8C2] pt-3 text-[11px] text-[#735C4E]">
          <span>Navigate with <kbd className="rounded border border-[#F1D8C2] bg-[#FFF8F2] px-1.5 py-0.5 font-mono text-[10px] text-[#2A0E00]">↑</kbd> <kbd className="rounded border border-[#F1D8C2] bg-[#FFF8F2] px-1.5 py-0.5 font-mono text-[10px] text-[#2A0E00]">↓</kbd></span>
          <span>Select <kbd className="rounded border border-[#F1D8C2] bg-[#FFF8F2] px-1.5 py-0.5 font-mono text-[10px] text-[#2A0E00]">Enter</kbd></span>
          <span>Close <kbd className="rounded border border-[#F1D8C2] bg-[#FFF8F2] px-1.5 py-0.5 font-mono text-[10px] text-[#2A0E00]">Esc</kbd></span>
        </div>
      </div>
    </dialog>
  );
}

export function MessShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, logout } = useMessAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setQuickOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  if (loading) {
    return (
      <div className="mq-sunset-theme flex min-h-screen items-center justify-center bg-[#FFF8F2] p-4">
        <div className="flex items-center gap-3 rounded-lg border border-[#F1D8C2] bg-white px-5 py-3 shadow-xs">
          <span className="h-2.5 w-2.5 animate-ping rounded-full bg-[#FF6A00]" />
          <span className="text-xs font-medium text-[#735C4E]">
            Verifying mess staff session...
          </span>
        </div>
      </div>
    );
  }

  if (!user || (user.role !== "mess_staff" && user.role !== "admin")) {
    return null;
  }

  const isActive = (item: NavItem) =>
    item.exact ? pathname === item.href : pathname.startsWith(item.href);

  const navContent = (
    <nav className="flex flex-col gap-1 px-3 py-2" aria-label="Mess navigation">
      {MESS_NAV_ITEMS.map((item) => {
        const active = isActive(item);
        return (
          <Link
            key={item.href}
            href={item.href}
            title={item.label}
            aria-current={active ? "page" : undefined}
            onClick={() => setMobileOpen(false)}
            className={`group flex items-center gap-3 rounded-lg px-3 py-2 text-xs transition-colors ${active
              ? "border border-[#FFB36B]/70 bg-white font-semibold text-[#A63A00] shadow-xs"
              : "font-medium text-[#5A1F00] hover:bg-[#FFF8F2]/75 hover:text-[#2A0E00]"
              }`}
          >
            {item.icon(active)}
            <span className="truncate">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );

  const userInitials = user.name
    ? user.name
      .split(" ")
      .map((p) => p[0])
      .slice(0, 2)
      .join("")
      .toUpperCase()
    : "MS";

  return (
    <div className="mq-sunset-theme flex min-h-screen bg-[#FFF8F2] text-[#2A0E00]">
      {/* Warm Cream Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[#F1D8C2] bg-[#FFE2C2] lg:sticky lg:top-0 lg:flex lg:h-dvh">
        {/* Brand Header */}
        <div className="flex h-15 shrink-0 items-center gap-3 border-b border-[#F1D8C2] px-5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#FF6A00] font-bold text-[#2A0E00] shadow-xs">
            M
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-sans text-sm font-bold text-[#2A0E00]">MessIQ</span>
            </div>
            <p className="truncate text-[10px] font-medium text-[#735C4E]">Kitchen Operations Desk</p>
          </div>
        </div>

        {/* Navigation Section */}
        <div className="min-h-0 flex-1 overflow-y-auto py-3">
          <div className="px-5 py-2">
            <p className="font-mono text-[10px] font-bold tracking-wider text-[#735C4E] uppercase">
              Operations
            </p>
          </div>
          {navContent}
        </div>

        {/* User Account Footer */}
        <div className="shrink-0 border-t border-[#F1D8C2] p-3">
          <div className="flex items-center gap-2.5 rounded-lg border border-[#F1D8C2] bg-white p-2.5 shadow-2xs">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#FF6A00] font-mono text-xs font-bold text-[#2A0E00]">
              {userInitials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-[#2A0E00]">{user.name}</p>
              <p className="truncate font-mono text-[10px] text-[#735C4E]">{user.email}</p>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Crisp White Top Header */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[#F1D8C2] bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="flex h-8 w-8 items-center justify-center rounded-md border border-[#F1D8C2] text-[#5A1F00] hover:bg-[#FFF8F2] hover:text-[#2A0E00] lg:hidden"
              aria-label="Open navigation menu"
            >
              ☰
            </button>
            <div className="hidden items-center gap-2 sm:flex">
              <span className="text-xs font-medium text-[#735C4E]">Kitchen Workspace</span>
              <span className="text-xs text-[#F1D8C2]">/</span>
              <span className="text-xs font-semibold text-[#2A0E00]">Operations Desk</span>
            </div>
          </div>

          {/* Centered Quick Jump Command Search Pill */}
          <div className="flex-1 max-w-md mx-4">
            <button
              type="button"
              onClick={() => setQuickOpen(true)}
              aria-label="Quick jump across Kitchen Desk"
              className="flex h-8.5 w-full items-center gap-2.5 rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 text-left transition hover:border-[#FFB36B] hover:bg-white focus:outline-none"
            >
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#FF6A00]" aria-hidden="true" />
              <span className="truncate text-xs font-medium text-[#735C4E]">
                Quick jump across Kitchen Desk...
              </span>
              <span className="ml-auto hidden rounded border border-[#F1D8C2] bg-white px-1.5 py-0.2 font-mono text-[10px] font-medium text-[#735C4E] sm:inline-block">
                Ctrl K
              </span>
            </button>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2.5">
            <span className="hidden items-center gap-1.5 text-[11px] font-semibold text-emerald-700 sm:flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
              Shift Active
            </span>
            <button
              type="button"
              onClick={() => void logout()}
              className="rounded-md border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-1 text-xs font-medium text-[#5A1F00] transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
            >
              Sign Out
            </button>
          </div>
        </header>

        {/* Page Content Stage */}
        <main className="flex-1 p-4 sm:p-6 lg:p-7">
          <div className="mb-5 flex flex-col justify-between gap-1 border-b border-[#F1D8C2] pb-3.5 sm:flex-row sm:items-end">
            <div>
              <h1 className="font-sans text-xl font-bold tracking-tight text-[#2A0E00] sm:text-2xl">
                {title}
              </h1>
              {subtitle && (
                <p className="mt-0.5 text-xs text-[#735C4E] sm:text-sm">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="mq-enter">{children}</div>
        </main>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#2A0E00]/35 transition-opacity"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-50 flex h-dvh w-72 flex-col bg-[#FFE2C2] border-r border-[#F1D8C2] shadow-2xl">
            <div className="flex h-15 shrink-0 items-center justify-between border-b border-[#F1D8C2] px-5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FF6A00] font-bold text-[#2A0E00]">
                  M
                </div>
                <span className="text-sm font-bold text-[#2A0E00]">MessIQ Kitchen Desk</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="flex h-7 w-7 items-center justify-center rounded-md border border-[#F1D8C2] bg-white text-xs text-[#5A1F00] hover:text-[#2A0E00]"
              >
                ✕
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto py-3">{navContent}</div>
            <div className="shrink-0 border-t border-[#F1D8C2] bg-white/70 p-3">
              <p className="truncate text-xs font-semibold text-[#2A0E00]">{user.name}</p>
              <p className="truncate font-mono text-[10px] text-[#735C4E]">{user.email}</p>
            </div>
          </aside>
        </div>
      )}

      <QuickJumpDialog
        open={quickOpen}
        onClose={() => setQuickOpen(false)}
        onSelect={(href) => router.push(href)}
      />
    </div>
  );
}
