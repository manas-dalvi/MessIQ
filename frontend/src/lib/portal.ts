export type PortalType = "admin" | "mess" | "student";

export interface PortalHeaderLike {
  headers: {
    get(name: string): string | null;
  };
}

export function detectPortal(
  request: PortalHeaderLike,
  env: Record<string, string | undefined> = process.env
): PortalType {
  // 1. Explicit environment configuration
  const envPortal = env.PORTAL_TYPE || env.NEXT_PUBLIC_PORTAL;
  if (envPortal === "admin" || envPortal === "mess" || envPortal === "student") {
    return envPortal;
  }

  // 2. Detect from Host / X-Forwarded-Host header
  const host =
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    "";

  if (host.includes(":3001")) return "mess";
  if (host.includes(":3002")) return "student";
  if (host.includes(":3000")) return "admin";

  return "admin";
}

export function detectClientPortal(): PortalType | null {
  const envPortal = process.env.NEXT_PUBLIC_PORTAL;
  if (envPortal === "admin" || envPortal === "mess" || envPortal === "student") {
    return envPortal;
  }
  if (typeof window !== "undefined") {
    const host = window.location.host;
    if (host.includes(":3001")) return "mess";
    if (host.includes(":3002")) return "student";
    if (host.includes(":3000")) return "admin";
  }
  return null;
}
