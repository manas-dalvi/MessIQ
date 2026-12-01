import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";

import { validateCsrfOrigin, validateProxyPath } from "@/lib/security";
import {
  BACKEND_BASE_URL,
  buildClearedAuthCookieOptions,
  MESS_TOKEN_COOKIE,
} from "@/lib/server-api";

const MESS_DISALLOWED_PREFIXES = new Set(["staff"]);

async function proxyMessRequest(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<NextResponse> {
  const csrf = validateCsrfOrigin(request);
  if (!csrf.ok) {
    return NextResponse.json({ detail: csrf.detail }, { status: csrf.status });
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(MESS_TOKEN_COOKIE)?.value;

  if (!token) {
    return NextResponse.json({ detail: "Not authenticated" }, { status: 401 });
  }

  const { path } = await context.params;
  const pathCheck = validateProxyPath(path);
  if (!pathCheck.ok) {
    return NextResponse.json(
      { detail: pathCheck.detail },
      { status: pathCheck.status }
    );
  }

  if (MESS_DISALLOWED_PREFIXES.has(path[0])) {
    return NextResponse.json({ detail: "Endpoint not available" }, { status: 404 });
  }

  const search = request.nextUrl.search;
  const targetUrl = `${BACKEND_BASE_URL}/api/v1/${pathCheck.targetPath}${search}`;

  const headers = new Headers();
  headers.set("Authorization", `Bearer ${token}`);
  const contentType = request.headers.get("content-type");
  if (contentType) {
    headers.set("Content-Type", contentType);
  }

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const body = hasBody ? await request.text() : undefined;

  try {
    const backendRes = await fetch(targetUrl, {
      method: request.method,
      headers,
      body,
      cache: "no-store",
    });

    const text = await backendRes.text();
    const res = new NextResponse(text, {
      status: backendRes.status,
      headers: {
        "Content-Type":
          backendRes.headers.get("content-type") || "application/json",
      },
    });
    if (backendRes.status === 401) {
      res.cookies.set(MESS_TOKEN_COOKIE, "", buildClearedAuthCookieOptions(request));
    }
    return res;
  } catch {
    return NextResponse.json(
      { detail: "Backend service unavailable" },
      { status: 502 }
    );
  }
}

export const GET = proxyMessRequest;
export const POST = proxyMessRequest;
export const PUT = proxyMessRequest;
export const PATCH = proxyMessRequest;
