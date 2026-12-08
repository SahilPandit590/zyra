import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import {
  buildClearSessionCookieOptions,
  getCurrentAuth,
} from "@/lib/auth";
import { SESSION_COOKIE_NAME } from "@/lib/constants";
import { assertSameOrigin } from "@/lib/csrf";
import { handleRouteError } from "@/lib/http";
import { getClientIpFromHeaders } from "@/lib/rate-limit";
import { logoutSession } from "@/services/auth-service";

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const cookieStore = await cookies();
    const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const auth = await getCurrentAuth();
    const ipAddress = getClientIpFromHeaders(request.headers);

    await logoutSession(rawToken, auth?.user.id, ipAddress);

    const response = NextResponse.json({
      ok: true,
      message: "You have been signed out.",
    });
    response.cookies.set(buildClearSessionCookieOptions(request));
    return response;
  } catch (error) {
    return handleRouteError(error);
  }
}
