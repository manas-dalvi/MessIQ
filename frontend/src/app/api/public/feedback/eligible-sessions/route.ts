import { NextRequest, NextResponse } from "next/server";

import { BACKEND_BASE_URL } from "@/lib/server-api";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const studentCode = request.nextUrl.searchParams.get("student_code")?.trim() ?? "";
  if (studentCode.length < 2) {
    return NextResponse.json(
      { detail: "Please enter a valid student code (at least 2 characters)." },
      { status: 422 }
    );
  }

  const targetUrl = `${BACKEND_BASE_URL}/api/v1/feedback/eligible-sessions?student_code=${encodeURIComponent(
    studentCode
  )}`;

  try {
    const backendRes = await fetch(targetUrl, {
      method: "GET",
      cache: "no-store",
    });
    const text = await backendRes.text();
    return new NextResponse(text, {
      status: backendRes.status,
      headers: {
        "Content-Type": backendRes.headers.get("content-type") || "application/json",
      },
    });
  } catch {
    return NextResponse.json(
      { detail: "Backend service unavailable" },
      { status: 502 }
    );
  }
}
