export const ALLOWED_PROXY_PREFIXES = new Set([
  "students",
  "staff",
  "menu-items",
  "meals",
  "attendance",
  "operations",
  "feedback",
  "recommendations",
]);

const SAFE_SEGMENT_RE = /^[a-zA-Z0-9._-]+$/;
const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export interface CookieSecurityEnv {
  NODE_ENV?: string;
  APP_ENV?: string;
  VERCEL_ENV?: string;
  COOKIE_SECURE?: string;
}

export function isLocalhostUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  try {
    const hostname = new URL(rawUrl).hostname.toLowerCase();
    return LOCAL_HOSTNAMES.has(hostname);
  } catch {
    return false;
  }
}

export function isHttpsRequest(request?: Request): boolean {
  if (!request) return false;
  const forwardedProto = request.headers.get("x-forwarded-proto");
  if (forwardedProto) {
    const firstProto = forwardedProto.split(",")[0].trim().toLowerCase();
    if (firstProto === "https") return true;
  }
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Determine whether auth cookies must carry the `Secure` attribute.
 *
 * - HTTPS requests always receive `Secure: true`, even if `COOKIE_SECURE=false`.
 * - Explicit production deployments (`APP_ENV=production`, `VERCEL_ENV=production`,
 *   or `NODE_ENV=production` on non-localhost origins) always receive `Secure: true`,
 *   even if `COOKIE_SECURE=false`.
 * - HTTP localhost/127.0.0.1 development and local `next start` testing allow
 *   `Secure: false` unless `COOKIE_SECURE=true`.
 */
export function resolveSecureCookie(
  request?: Request,
  env: CookieSecurityEnv = process.env
): boolean {
  if (isHttpsRequest(request)) {
    return true;
  }

  if (env.APP_ENV === "production" || env.VERCEL_ENV === "production") {
    return true;
  }

  if (env.NODE_ENV === "production") {
    if (request && isLocalhostUrl(request.url)) {
      return env.COOKIE_SECURE === "true";
    }
    return true;
  }

  return env.COOKIE_SECURE === "true";
}

export type ProxyPathValidationResult =
  | { ok: true; targetPath: string }
  | { ok: false; status: 400 | 404; detail: string };

/**
 * Validate and normalize catch-all proxy segments against an explicit allowlist.
 */
export function validateProxyPath(segments: string[]): ProxyPathValidationResult {
  if (!Array.isArray(segments) || segments.length === 0) {
    return { ok: false, status: 400, detail: "Missing backend path" };
  }

  const cleaned: string[] = [];
  for (const rawSegment of segments) {
    if (!rawSegment) {
      return { ok: false, status: 400, detail: "Malformed path segment" };
    }

    let decoded: string;
    try {
      decoded = decodeURIComponent(rawSegment);
    } catch {
      return { ok: false, status: 400, detail: "Malformed path encoding" };
    }

    if (
      rawSegment === "." ||
      rawSegment === ".." ||
      decoded === "." ||
      decoded === ".." ||
      decoded.includes("/") ||
      decoded.includes("\\") ||
      decoded.includes("\0") ||
      !SAFE_SEGMENT_RE.test(rawSegment) ||
      !SAFE_SEGMENT_RE.test(decoded)
    ) {
      return { ok: false, status: 400, detail: "Invalid path segment" };
    }

    cleaned.push(rawSegment);
  }

  if (!ALLOWED_PROXY_PREFIXES.has(cleaned[0])) {
    return { ok: false, status: 404, detail: "Endpoint not available" };
  }

  return { ok: true, targetPath: cleaned.join("/") };
}

export interface CsrfValidationEnv {
  NODE_ENV?: string;
  APP_ENV?: string;
  VERCEL_ENV?: string;
  APP_ORIGIN?: string;
  NEXT_PUBLIC_APP_ORIGIN?: string;
  [key: string]: string | undefined;
}

export type CsrfValidationResult =
  | { ok: true }
  | { ok: false; status: 403; detail: string };

/**
 * Validate same-origin for state-changing cookie-authenticated requests (POST, PUT, PATCH).
 * Does not trust X-Forwarded-Host headers.
 */
export function validateCsrfOrigin(
  request: Request,
  env: CsrfValidationEnv = process.env
): CsrfValidationResult {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return { ok: true };
  }

  const isProduction =
    env.APP_ENV === "production" ||
    env.VERCEL_ENV === "production" ||
    env.NODE_ENV === "production";

  const configuredRaw = env.APP_ORIGIN || env.NEXT_PUBLIC_APP_ORIGIN;
  const allowedOrigins = new Set<string>();

  if (configuredRaw) {
    for (const entry of configuredRaw.split(",")) {
      const trimmed = entry.trim();
      if (!trimmed) continue;
      try {
        allowedOrigins.add(new URL(trimmed).origin);
      } catch {
        // Ignore malformed configured origin entry
      }
    }
  } else if (isProduction) {
    return {
      ok: false,
      status: 403,
      detail: "Application origin must be configured in production",
    };
  } else {
    try {
      const reqUrl = new URL(request.url);
      allowedOrigins.add(reqUrl.origin);
      const localHost = reqUrl.hostname.toLowerCase();
      if (LOCAL_HOSTNAMES.has(localHost) || localHost === "0.0.0.0") {
        const portSuffix = reqUrl.port ? `:${reqUrl.port}` : "";
        allowedOrigins.add(`${reqUrl.protocol}//localhost${portSuffix}`);
        allowedOrigins.add(`${reqUrl.protocol}//127.0.0.1${portSuffix}`);
      }
    } catch {
      return { ok: false, status: 403, detail: "Unable to verify request origin" };
    }
  }

  if (allowedOrigins.size === 0) {
    return { ok: false, status: 403, detail: "No valid application origin configured" };
  }

  const originHeader = request.headers.get("origin");
  if (originHeader) {
    try {
      const requestOrigin = new URL(originHeader).origin;
      if (allowedOrigins.has(requestOrigin)) {
        return { ok: true };
      }
    } catch {
      return { ok: false, status: 403, detail: "Invalid Origin header" };
    }
    return { ok: false, status: 403, detail: "Cross-origin request rejected" };
  }

  const refererHeader = request.headers.get("referer");
  if (refererHeader) {
    try {
      const refererOrigin = new URL(refererHeader).origin;
      if (allowedOrigins.has(refererOrigin)) {
        return { ok: true };
      }
    } catch {
      return { ok: false, status: 403, detail: "Invalid Referer header" };
    }
    return { ok: false, status: 403, detail: "Cross-origin referer rejected" };
  }

  return { ok: false, status: 403, detail: "Missing Origin header" };
}
