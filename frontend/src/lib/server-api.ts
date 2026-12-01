import { resolveSecureCookie } from "@/lib/security";

export const BACKEND_BASE_URL =
  process.env.BACKEND_API_URL?.replace(/\/+$/, "") || "http://127.0.0.1:8000";

export const ADMIN_TOKEN_COOKIE = "messiq_admin_token";
export const MESS_TOKEN_COOKIE = "messiq_mess_token";

export function isSecureCookie(request?: Request): boolean {
  return resolveSecureCookie(request);
}

export function buildAuthCookieOptions(request: Request, maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isSecureCookie(request),
    path: "/",
    maxAge,
  };
}

export function buildClearedAuthCookieOptions(request: Request) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isSecureCookie(request),
    path: "/",
    maxAge: 0,
  };
}
