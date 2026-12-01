"use client";

import { useEffect, useId, type ReactNode } from "react";

export const MESS_CARD_CLS =
  "rounded-xl border border-[#F1D8C2] bg-white shadow-xs";

export const MESS_SUBTLE_CARD_CLS =
  "rounded-xl border border-[#F1D8C2] bg-[#FFF8F2]";

export const MESS_INPUT_CLS =
  "w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 text-xs text-[#2A0E00] placeholder:text-[#735C4E]/60 transition focus:border-[#FF6A00] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/20 disabled:cursor-not-allowed disabled:opacity-60";

export const MESS_SELECT_CLS =
  "rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3 py-2 text-xs text-[#2A0E00] transition focus:border-[#FF6A00] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/20 disabled:cursor-not-allowed disabled:opacity-60";

export const MESS_BTN_PRIMARY_CLS =
  "inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#FF6A00] px-4 py-2 text-xs font-semibold text-[#2A0E00] shadow-xs transition hover:bg-[#E85E00] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A63A00] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer";

export const MESS_BTN_SECONDARY_CLS =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#F1D8C2] bg-white px-3.5 py-2 text-xs font-semibold text-[#2A0E00] transition hover:border-[#FFB36B] hover:bg-[#FFF8F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A63A00] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer";

export const MESS_BTN_SUBTLE_CLS =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#F1D8C2] bg-white px-3 py-1.5 text-xs font-medium text-[#2A0E00] transition hover:border-[#FFB36B] hover:text-[#A63A00] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A63A00] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer";

const ALERT_STYLES = {
  error: "border-rose-200 bg-rose-50 text-rose-900",
  warning: "border-[#FFB36B] bg-[#FFE2C2]/60 text-[#5A1F00]",
  success: "border-emerald-200 bg-emerald-50 text-emerald-900",
  info: "border-[#F1D8C2] bg-[#FFF8F2] text-[#2A0E00]",
} as const;

export function MessAlert({
  variant = "error",
  title,
  children,
  onRetry,
  className = "",
}: {
  variant?: keyof typeof ALERT_STYLES;
  title?: string;
  children: ReactNode;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      className={`rounded-xl border px-4 py-3 text-xs ${ALERT_STYLES[variant]} ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5">
          {title && <p className="font-semibold text-[#2A0E00]">{title}</p>}
          <div className="leading-relaxed">{children}</div>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="shrink-0 rounded-lg border border-[#F1D8C2] bg-white px-3 py-1 text-xs font-semibold text-[#2A0E00] transition hover:border-[#FF6A00] hover:text-[#A63A00] cursor-pointer"
          >
            Retry
          </button>
        )}
      </div>
    </div>
  );
}

export function MessEmptyState({
  title,
  description,
  action,
  className = "",
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl border border-dashed border-[#F1D8C2] bg-[#FFF8F2] px-5 py-8 text-center ${className}`}
    >
      <p className="text-sm font-semibold text-[#2A0E00]">{title}</p>
      {description && (
        <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[#735C4E]">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function MessTableSkeleton({
  rows = 5,
  cols = 5,
}: {
  rows?: number;
  cols?: number;
}) {
  return (
    <div className="space-y-2.5 p-4" aria-busy="true" aria-label="Loading data">
      <div
        className="grid gap-3 border-b border-[#F1D8C2] pb-2.5"
        style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: cols }).map((_, i) => (
          <div key={i} className="h-3 animate-pulse rounded bg-[#FFE2C2]" />
        ))}
      </div>
      {Array.from({ length: rows }).map((_, r) => (
        <div
          key={r}
          className="grid gap-3 py-2"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: cols }).map((__, c) => (
            <div key={c} className="h-4 animate-pulse rounded bg-[#FFF8F2]" />
          ))}
        </div>
      ))}
    </div>
  );
}

export function MessCardGridSkeleton({
  count = 4,
  colsClass = "sm:grid-cols-2 lg:grid-cols-4",
}: {
  count?: number;
  colsClass?: string;
}) {
  return (
    <div className={`grid gap-4 ${colsClass}`} aria-busy="true" aria-label="Loading cards">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="h-28 animate-pulse rounded-xl border border-[#F1D8C2] bg-white p-5"
        >
          <div className="h-3 w-24 rounded bg-[#FFE2C2]" />
          <div className="mt-3 h-7 w-20 rounded bg-[#FFF8F2]" />
          <div className="mt-3 h-2.5 w-32 rounded bg-[#FFE2C2]/60" />
        </div>
      ))}
    </div>
  );
}

export function MessPagination({
  page,
  totalPages,
  total,
  label = "records",
  onPrev,
  onNext,
}: {
  page: number;
  totalPages: number;
  total: number;
  label?: string;
  onPrev: () => void;
  onNext: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#F1D8C2] bg-[#FFF8F2] px-4 py-3 text-xs text-[#735C4E]">
      <span className="font-mono tabular-nums">
        Page {page} of {Math.max(1, totalPages)} · {total.toLocaleString("en-IN")} {label}
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onPrev}
          disabled={page <= 1}
          className={MESS_BTN_SUBTLE_CLS}
        >
          Previous
        </button>
        <button
          type="button"
          onClick={onNext}
          disabled={page >= totalPages}
          className={MESS_BTN_SUBTLE_CLS}
        >
          Next
        </button>
      </div>
    </div>
  );
}

export function MessModal({
  open,
  title,
  subtitle,
  onClose,
  maxWidthClass = "max-w-lg",
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  maxWidthClass?: string;
  children: ReactNode;
}) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2A0E00]/35 p-4 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`w-full ${maxWidthClass} rounded-xl border border-[#F1D8C2] bg-white p-5 sm:p-6 text-[#2A0E00] shadow-xl`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#F1D8C2] pb-3.5">
          <div>
            <h3 id={titleId} className="text-base font-bold text-[#2A0E00]">
              {title}
            </h3>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[#735C4E]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#F1D8C2] bg-[#FFF8F2] text-xs text-[#735C4E] transition hover:border-[#FF6A00] hover:text-[#2A0E00] cursor-pointer"
          >
            ✕
          </button>
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}
