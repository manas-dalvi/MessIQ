"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

import { ApiError, apiClient } from "@/lib/api-client";

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function fillDemoCredentials() {
    setEmail("admin@messiq.example.test");
    setPassword("AdminDemo!2026");
    setError(null);
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await apiClient.login(email.trim(), password);
      router.replace("/admin");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Unable to sign in. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F3F6FB] px-4 py-12">
      <div className="mq-enter w-full max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-8 shadow-sm">
        <div className="border-b border-[#E2E8F0] pb-5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#356AE6]">
              Admin Desk
            </span>
            <span className="font-mono text-[11px] text-[#64748B]">MessIQ Enterprise</span>
          </div>
          <div className="mt-4 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#356AE6] font-bold text-white shadow-xs">
              M
            </div>
            <div>
              <h1 className="font-sans text-xl font-bold tracking-tight text-[#17243A]">
                Administrator Sign In
              </h1>
              <p className="text-xs text-[#64748B]">
                Hostel student directory, staff governance &amp; analytics
              </p>
            </div>
          </div>
        </div>

        {/* Demo Credentials Quick Fill Box */}
        <div className="mt-5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
              Demo Credentials (Local Dev)
            </span>
            <button
              type="button"
              onClick={fillDemoCredentials}
              className="rounded-md bg-[#356AE6] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-[#2655BF] cursor-pointer"
            >
              Autofill
            </button>
          </div>
          <div className="mt-2 space-y-1 font-mono text-[11px] text-[#17243A]">
            <div>User: <span className="font-semibold select-all text-[#356AE6]">admin@messiq.example.test</span></div>
            <div>Pass: <span className="font-semibold select-all text-[#64748B]">AdminDemo!2026</span></div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
            >
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="email"
              className="block text-[11px] font-semibold uppercase tracking-wider text-[#64748B]"
            >
              Email Address
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@messiq.example.test"
              className="mt-1.5 w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-sm text-[#17243A] placeholder:text-[#94A3B8] transition focus:border-[#356AE6] focus:outline-none focus:ring-2 focus:ring-[#356AE6]/15"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="block text-[11px] font-semibold uppercase tracking-wider text-[#64748B]"
            >
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="mt-1.5 w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-sm text-[#17243A] placeholder:text-[#94A3B8] transition focus:border-[#356AE6] focus:outline-none focus:ring-2 focus:ring-[#356AE6]/15"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-[#356AE6] py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#2655BF] disabled:opacity-60 cursor-pointer"
          >
            {submitting ? "Signing in..." : "Sign In to Admin Workspace"}
          </button>
        </form>
      </div>
    </main>
  );
}
