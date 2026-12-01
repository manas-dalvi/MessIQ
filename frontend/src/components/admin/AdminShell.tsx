"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { useAdminAuth } from "@/components/admin/AdminAuthContext";

interface NavItem {
  href: string;
  label: string;
  description: string;
  exact?: boolean;
  icon: (active: boolean) => React.ReactNode;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/admin",
    label: "Overview",
    description: "Executive KPIs, 7-day attendance & waste intelligence",
    exact: true,
    icon: (active) => (
      <svg
        className={`h-4 w-4 shrink-0 transition-colors ${active ? "text-white" : "text-[#94A3B8]"}`}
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
    href: "/admin/students",
    label: "Students",
    description: "Hostel student directory, RFID cards & active status",
    icon: (active) => (
      <svg
        className={`h-4 w-4 shrink-0 transition-colors ${active ? "text-white" : "text-[#94A3B8]"}`}
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth="1.8"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z"
        />
      </svg>
    ),
  },
  {
    href: "/admin/staff",
    label: "Staff & Admins",
    description: "Mess staff accounts, roles & access governance",
    icon: (active) => (
      <svg
        className={`h-4 w-4 shrink-0 transition-colors ${active ? "text-white" : "text-[#94A3B8]"}`}
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth="1.8"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z"
        />
      </svg>
    ),
  },
  {
    href: "/admin/menu",
    label: "Menu Catalog",
    description: "Dish master catalog, categories & availability",
    icon: (active) => (
      <svg
        className={`h-4 w-4 shrink-0 transition-colors ${active ? "text-white" : "text-[#94A3B8]"}`}
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth="1.8"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25"
        />
      </svg>
    ),
  },
  {
    href: "/admin/meals",
    label: "Meal Sessions",
    description: "Schedule breakfast, lunch, dinner & dish assignments",
    icon: (active) => (
      <svg
        className={`h-4 w-4 shrink-0 transition-colors ${active ? "text-white" : "text-[#94A3B8]"}`}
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
    href: "/admin/analytics",
    label: "Analytics & Insights",
    description: "Multi-page attendance, waste & feedback intelligence",
    icon: (active) => (
      <svg
        className={`h-4 w-4 shrink-0 transition-colors ${active ? "text-white" : "text-[#94A3B8]"}`}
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
  const filtered = NAV_ITEMS.filter((item) =>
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
      className="mq-modal m-auto w-[min(calc(100%-24px),520px)] p-0"
    >
      <div className="p-5">
        <div className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#EEF4FF] text-[#356AE6]">
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
              </svg>
            </span>
            <h2 id={labelId} className="font-sans text-base font-bold text-[#17243A]">
              Quick Jump across Admin Desk
            </h2>
          </div>
          <button
            type="button"
            onClick={() => ref.current?.close()}
            aria-label="Close quick jump"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E8F0] text-sm text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#17243A]"
          >
            ✕
          </button>
        </div>

        <div className="mt-4">
          <label className="flex items-center gap-2.5 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2.5 focus-within:border-[#356AE6] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#356AE6]/15">
            <svg className="h-4 w-4 text-[#64748B]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
              }}
              placeholder="Search views, students, staff, menu, analytics..."
              aria-label="Filter Admin views"
              className="w-full bg-transparent text-sm text-[#17243A] placeholder:text-[#94A3B8] focus:outline-none"
            />
          </label>
        </div>

        <div className="mt-3.5 max-h-[300px] space-y-1.5 overflow-y-auto" role="listbox" aria-label="Admin views">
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
                className={`flex w-full items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left transition ${
                  isHighlighted
                    ? "border-[#356AE6] bg-[#EEF4FF] text-[#17243A]"
                    : "border-transparent bg-transparent hover:border-[#E2E8F0] hover:bg-[#F8FAFC]"
                }`}
              >
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${
                  isHighlighted ? "bg-[#356AE6] text-white" : "bg-[#F1F5F9] text-[#64748B]"
                }`}>
                  {item.icon(isHighlighted)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[#17243A]">{item.label}</p>
                  <p className="truncate text-[11px] text-[#64748B]">{item.description}</p>
                </div>
                <span className={`font-mono text-xs ${isHighlighted ? "text-[#356AE6]" : "text-[#94A3B8]"}`}>
                  &rarr;
                </span>
              </button>
            );
          })}
          {filtered.length === 0 && (
            <p className="py-6 text-center text-xs text-[#64748B]" role="status">
              No matching views found for &ldquo;{query}&rdquo;.
            </p>
          )}
        </div>
        <div className="mt-4 flex items-center justify-between border-t border-[#E2E8F0] pt-3 text-[11px] text-[#64748B]">
          <span>Navigate with <kbd className="rounded border border-[#CBD5E1] bg-[#F1F5F9] px-1 py-0.5 font-mono text-[10px]">↑</kbd> <kbd className="rounded border border-[#CBD5E1] bg-[#F1F5F9] px-1 py-0.5 font-mono text-[10px]">↓</kbd></span>
          <span>Select <kbd className="rounded border border-[#CBD5E1] bg-[#F1F5F9] px-1 py-0.5 font-mono text-[10px]">Enter</kbd></span>
          <span>Close <kbd className="rounded border border-[#CBD5E1] bg-[#F1F5F9] px-1 py-0.5 font-mono text-[10px]">Esc</kbd></span>
        </div>
      </div>
    </dialog>
  );
}

export function AdminShell({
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
  const { user, loading, logout } = useAdminAuth();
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
      <div className="flex min-h-screen items-center justify-center bg-[#F3F6FB] p-4">
        <div className="flex items-center gap-3 rounded-xl border border-[#E2E8F0] bg-white px-6 py-4 shadow-xs">
          <span className="h-3 w-3 animate-ping rounded-full bg-[#356AE6]" />
          <span className="text-sm font-medium text-[#64748B]">
            Verifying administrator session...
          </span>
        </div>
      </div>
    );
  }

  if (!user || user.role !== "admin") {
    return null;
  }

  const isActive = (item: NavItem) =>
    item.exact ? pathname === item.href : pathname.startsWith(item.href);

  const navContent = (
    <nav className="flex flex-col gap-1 px-3 py-2" aria-label="Admin navigation">
      {NAV_ITEMS.map((item) => {
        const active = isActive(item);
        return (
          <Link
            key={item.href}
            href={item.href}
            title={item.label}
            aria-current={active ? "page" : undefined}
            onClick={() => setMobileOpen(false)}
            className={`group flex items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-semibold transition-all ${
              active
                ? "bg-[#356AE6] text-white shadow-xs"
                : "text-[#94A3B8] hover:bg-[#1E304C] hover:text-white"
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
    : "AD";

  return (
    <div className="flex min-h-screen bg-[#F3F6FB] text-[#17243A]">
      {/* Desktop Fixed Deep Navy Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[#243656] bg-[#17243A] lg:sticky lg:top-0 lg:flex lg:h-dvh">
        {/* Brand Header */}
        <div className="flex h-16 shrink-0 items-center gap-3 border-b border-[#243656] px-5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#356AE6] font-bold text-white shadow-xs">
            M
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-sans text-sm font-bold text-white">MessIQ</span>
            </div>
            <p className="truncate text-[10px] text-[#94A3B8]">Admin Control Desk</p>
          </div>
        </div>

        {/* Navigation Section */}
        <div className="min-h-0 flex-1 overflow-y-auto py-3">
          <div className="px-5 py-2">
            <p className="font-mono text-[10px] font-semibold tracking-wider text-[#64748B] uppercase">
              Main Menu
            </p>
          </div>
          {navContent}
        </div>

        {/* User Account Footer */}
        <div className="shrink-0 border-t border-[#243656] p-4">
          <div className="flex items-center gap-3 rounded-lg border border-[#243656] bg-[#1A2840] p-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#356AE6] font-mono text-xs font-bold text-white">
              {userInitials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-white">{user.name}</p>
              <p className="truncate font-mono text-[10px] text-[#8DA0B8]">{user.email}</p>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Top Navbar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-[#E2E8F0] bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#CBD5E1] text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#17243A] lg:hidden"
              aria-label="Open navigation menu"
            >
              ☰
            </button>
            <div className="hidden items-center gap-2 sm:flex">
              <span className="text-xs font-medium text-[#64748B]">Workspace</span>
              <span className="text-xs text-[#CBD5E1]">/</span>
              <span className="text-xs font-semibold text-[#17243A]">Admin Desk</span>
            </div>
          </div>

          {/* Centered Quick Jump Command Search Pill */}
          <div className="flex-1 max-w-md mx-4">
            <button
              type="button"
              onClick={() => setQuickOpen(true)}
              aria-label="Quick jump across Admin Desk"
              className="flex h-9 w-full items-center gap-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-left transition hover:border-[#356AE6]/40 hover:bg-white focus:outline-none"
            >
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#356AE6]" aria-hidden="true" />
              <span className="truncate text-xs font-medium text-[#64748B]">
                Quick jump across Admin Desk...
              </span>
              <span className="ml-auto hidden rounded border border-[#E2E8F0] bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#64748B] sm:inline-block">
                Ctrl K
              </span>
            </button>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-1.5 text-[11px] font-semibold text-[#64748B] sm:flex">
              <span className="h-1.5 w-1.5 rounded-full bg-[#356AE6]" />
              Administrator
            </span>
            <button
              type="button"
              onClick={() => void logout()}
              className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#64748B] transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
            >
              Sign Out
            </button>
          </div>
        </header>

        {/* Page Content Stage */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mb-6 flex flex-col justify-between gap-1 border-b border-[#E2E8F0] pb-4 sm:flex-row sm:items-end">
            <div>
              <h1 className="font-sans text-xl font-bold tracking-tight text-[#17243A] sm:text-2xl">
                {title}
              </h1>
              {subtitle && (
                <p className="mt-1 text-xs text-[#64748B] sm:text-sm">{subtitle}</p>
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
            className="fixed inset-0 bg-[#0F172A]/50 transition-opacity"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-50 flex h-dvh w-72 flex-col bg-[#17243A] shadow-xl">
            <div className="flex h-16 shrink-0 items-center justify-between border-b border-[#243656] px-5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#356AE6] font-bold text-white">
                  M
                </div>
                <span className="text-sm font-bold text-white">MessIQ Admin</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#243656] text-[#94A3B8] hover:text-white"
              >
                ✕
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto py-3">{navContent}</div>
            <div className="shrink-0 border-t border-[#243656] p-4">
              <p className="truncate text-xs font-semibold text-white">{user.name}</p>
              <p className="truncate font-mono text-[10px] text-[#8DA0B8]">{user.email}</p>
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
