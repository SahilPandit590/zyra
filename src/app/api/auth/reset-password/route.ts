import { NextRequest, NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/csrf";
import { handleRouteError, parseJsonBody } from "@/lib/http";
import { getClientIpFromHeaders } from "@/lib/rate-limit";
import { resetPasswordSchema } from "@/lib/validations";
import { consumeResetOrInviteToken } from "@/services/auth-service";

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const body = await parseJsonBody(request, resetPasswordSchema);
    const ipAddress = getClientIpFromHeaders(request.headers);

    await consumeResetOrInviteToken(body.token, body.password, ipAddress);

    return NextResponse.json({
      ok: true,
      message: "Your password has been updated. You may now sign in.",
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
