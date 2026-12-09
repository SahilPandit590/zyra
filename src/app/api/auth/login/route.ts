import { NextRequest, NextResponse } from "next/server";
import { buildSessionCookieOptions } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { handleRouteError, parseJsonBody } from "@/lib/http";
import { getClientIpFromHeaders } from "@/lib/rate-limit";
import { loginSchema } from "@/lib/validations";
import { loginWithPassword } from "@/services/auth-service";

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const body = await parseJsonBody(request, loginSchema);
    const ipAddress = getClientIpFromHeaders(request.headers);

    const result = await loginWithPassword({
      email: body.email,
      employeeId: body.employeeId,
      password: body.password,
      rememberMe: body.rememberMe,
      ipAddress,
    });

    const response = NextResponse.json({
      user: result.user,
      redirectTo: result.redirectTo,
    });

    response.cookies.set({
      ...buildSessionCookieOptions(result.expiresAt, request),
      value: result.rawToken,
    });

    return response;
  } catch (error) {
    return handleRouteError(error);
  }
}
