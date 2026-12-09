import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { RateLimitError } from "@/lib/errors";
import { getRequestOrigin, handleRouteError } from "@/lib/http";
import { checkRateLimit, getClientIpFromHeaders } from "@/lib/rate-limit";
import { resendUserInvitation } from "@/services/user-service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const auth = await requireAuth();
    const { id } = await context.params;
    const ipAddress = getClientIpFromHeaders(request.headers);

    const rate = checkRateLimit(
      `resend-invite:${auth.user.id}:${id}`,
      5,
      15 * 60 * 1000
    );
    if (!rate.allowed) {
      throw new RateLimitError(rate.retryAfterSeconds);
    }

    const result = await resendUserInvitation(
      auth.user,
      id,
      ipAddress,
      getRequestOrigin(request)
    );
    return NextResponse.json({
      ok: true,
      message: `Onboarding invitation sent to ${result.email}.`,
      ...result,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
