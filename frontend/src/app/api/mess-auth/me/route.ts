import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import {
  BACKEND_BASE_URL,
  buildClearedAuthCookieOptions,
  MESS_TOKEN_COOKIE,
} from "@/lib/server-api";

const ALLOWED_MESS_ROLES = new Set(["mess_staff", "admin"]);

export async function GET(request: Request): Promise<NextResponse> {
  const cookieStore = await cookies();
  const token = cookieStore.get(MESS_TOKEN_COOKIE)?.value;

  if (!token) {
    return NextResponse.json({ detail: "Not authenticated" }, { status: 401 });
  }

  try {
    const backendRes = await fetch(`${BACKEND_BASE_URL}/api/v1/auth/me`, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });

    const data = await backendRes.json().catch(() => ({}));
    if (!backendRes.ok) {
      const res = NextResponse.json(
        { detail: data.detail || "Session expired" },
        { status: backendRes.status }
      );
      res.cookies.set(MESS_TOKEN_COOKIE, "", buildClearedAuthCookieOptions(request));
      return res;
    }

    if (!ALLOWED_MESS_ROLES.has(data.role)) {
      const res = NextResponse.json(
        { detail: "Mess staff privileges required" },
        { status: 403 }
      );
      res.cookies.set(MESS_TOKEN_COOKIE, "", buildClearedAuthCookieOptions(request));
      return res;
    }

    return NextResponse.json({ user: data }, { status: 200 });
  } catch {
    return NextResponse.json(
      { detail: "Unable to verify session with backend" },
      { status: 502 }
    );
  }
}
