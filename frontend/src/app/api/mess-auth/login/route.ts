import { NextResponse } from "next/server";

import { validateCsrfOrigin } from "@/lib/security";
import {
  BACKEND_BASE_URL,
  buildAuthCookieOptions,
  MESS_TOKEN_COOKIE,
} from "@/lib/server-api";

const ALLOWED_MESS_ROLES = new Set(["mess_staff", "admin"]);

export async function POST(request: Request): Promise<NextResponse> {
  const csrf = validateCsrfOrigin(request);
  if (!csrf.ok) {
    return NextResponse.json({ detail: csrf.detail }, { status: csrf.status });
  }

  try {
    const body = await request.json();
    const backendRes = await fetch(`${BACKEND_BASE_URL}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });

    const data = await backendRes.json().catch(() => ({}));
    if (!backendRes.ok) {
      return NextResponse.json(
        { detail: data.detail || "Authentication failed" },
        { status: backendRes.status }
      );
    }

    if (!ALLOWED_MESS_ROLES.has(data.user?.role)) {
      return NextResponse.json(
        { detail: "Mess staff or administrator privileges required." },
        { status: 403 }
      );
    }

    const response = NextResponse.json({ user: data.user }, { status: 200 });
    const maxAge = typeof data.expires_in === "number" ? data.expires_in : 3600;
    response.cookies.set(
      MESS_TOKEN_COOKIE,
      data.access_token,
      buildAuthCookieOptions(request, maxAge)
    );
    return response;
  } catch {
    return NextResponse.json(
      { detail: "Unable to reach authentication service" },
      { status: 502 }
    );
  }
}
