"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

import { ApiError } from "@/lib/api-client";
import { messClient } from "@/lib/mess-client";

export default function MessLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function fillDemoCredentials() {
    setEmail("staff1@messiq.example.test");
    setPassword("StaffDemo!2026");
    setError(null);
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await messClient.login(email.trim(), password);
      router.replace("/mess");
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
    <main className="mq-sunset-theme flex min-h-screen items-center justify-center bg-[#FFF8F2] px-4 py-12 text-[#2A0E00]">
      <div className="mq-enter w-full max-w-md rounded-2xl border border-[#F1D8C2] bg-white p-7 shadow-lg">
        <div className="border-b border-[#F1D8C2] pb-5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#A63A00]">
              Kitchen Desk
            </span>
            <span className="font-mono text-[11px] text-[#735C4E]">Restaurant &amp; Kitchen Operations</span>
          </div>
          <div className="mt-4 flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#FF6A00] font-bold text-[#2A0E00] shadow-xs">
              M
            </div>
            <div>
              <h1 className="font-sans text-xl font-bold tracking-tight text-[#2A0E00]">
                Mess Staff Sign In
              </h1>
              <p className="text-xs text-[#735C4E]">
                Daily RFID attendance reconciliation &amp; food production
              </p>
            </div>
          </div>
        </div>

        {/* Demo Credentials Quick Fill Box */}
        <div className="mt-5 rounded-lg border border-[#F1D8C2] bg-[#FFE2C2]/45 p-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#735C4E]">
              Demo Credentials (Local Dev)
            </span>
            <button
              type="button"
              onClick={fillDemoCredentials}
              className="rounded-md border border-[#F1D8C2] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#5A1F00] transition hover:border-[#FF6A00] hover:text-[#A63A00] cursor-pointer"
            >
              Autofill
            </button>
          </div>
          <div className="mt-2 space-y-1 font-mono text-[11px] text-[#2A0E00]">
            <div>User: <span className="font-semibold select-all text-[#A63A00]">staff1@messiq.example.test</span></div>
            <div>Pass: <span className="font-semibold select-all text-[#735C4E]">StaffDemo!2026</span></div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
            >
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="mess-email"
              className="block text-[11px] font-semibold uppercase tracking-wider text-[#735C4E]"
            >
              Email Address
            </label>
            <input
              id="mess-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="staff1@messiq.example.test"
              className="mt-1.5 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3.5 py-2 text-sm text-[#2A0E00] placeholder:text-[#735C4E]/70 transition focus:border-[#FF6A00] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/20"
            />
          </div>

          <div>
            <label
              htmlFor="mess-password"
              className="block text-[11px] font-semibold uppercase tracking-wider text-[#735C4E]"
            >
              Password
            </label>
            <input
              id="mess-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="mt-1.5 w-full rounded-lg border border-[#F1D8C2] bg-[#FFF8F2] px-3.5 py-2 text-sm text-[#2A0E00] placeholder:text-[#735C4E]/70 transition focus:border-[#FF6A00] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FF6A00]/20"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-[#FF6A00] py-2.5 text-xs font-semibold text-[#2A0E00] shadow-xs transition hover:bg-[#E85E00] disabled:opacity-60 cursor-pointer"
          >
            {submitting ? "Signing in..." : "Sign In to Kitchen Desk"}
          </button>
        </form>
      </div>
    </main>
  );
}
