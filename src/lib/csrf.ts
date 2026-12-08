import { NextRequest } from "next/server";
import { ForbiddenError } from "./errors";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Enforces same-origin requests on state-changing API calls alongside SameSite=Lax cookies.
 */
export function assertSameOrigin(request: NextRequest): void {
  if (SAFE_METHODS.has(request.method.toUpperCase())) {
    return;
  }

  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  const rawHost =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const host = rawHost?.split(",")[0]?.trim();

  const allowedOrigins = new Set<string>();
  if (host) {
    const rawProto = request.headers.get("x-forwarded-proto") ?? "http";
    const proto = rawProto.split(",")[0]?.trim() || "http";
    allowedOrigins.add(`${proto}://${host}`);
    allowedOrigins.add(`https://${host}`);
    allowedOrigins.add(`http://${host}`);
  }
  for (const urlCandidate of [
    process.env.APP_URL,
    process.env.NEXT_PUBLIC_SITE_URL,
  ]) {
    if (!urlCandidate) continue;
    try {
      allowedOrigins.add(new URL(urlCandidate).origin);
    } catch {
      // Ignore malformed configured URL
    }
  }

  if (origin) {
    if (!allowedOrigins.has(origin)) {
      throw new ForbiddenError("Cross-origin request rejected.");
    }
    return;
  }

  if (referer) {
    try {
      const refererOrigin = new URL(referer).origin;
      if (!allowedOrigins.has(refererOrigin)) {
        throw new ForbiddenError("Cross-origin request rejected.");
      }
      return;
    } catch (error) {
      if (error instanceof ForbiddenError) {
        throw error;
      }
      throw new ForbiddenError("Invalid request referer.");
    }
  }
}
