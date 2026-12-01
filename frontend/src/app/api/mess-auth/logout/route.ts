import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { validateCsrfOrigin } from "@/lib/security";
import {
  BACKEND_BASE_URL,
  buildClearedAuthCookieOptions,
  MESS_TOKEN_COOKIE,
} from "@/lib/server-api";

export async function POST(request: Request): Promise<NextResponse> {
  const csrf = validateCsrfOrigin(request);
  if (!csrf.ok) {
    return NextResponse.json({ detail: csrf.detail }, { status: csrf.status });
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(MESS_TOKEN_COOKIE)?.value;

  if (token) {
    try {
      await fetch(`${BACKEND_BASE_URL}/api/v1/auth/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
    } catch {
      // Stateless JWT: still clear local HttpOnly cookie
    }
  }

  const response = NextResponse.json({ message: "Logged out" }, { status: 200 });
  response.cookies.set(MESS_TOKEN_COOKIE, "", buildClearedAuthCookieOptions(request));
  return response;
}
