import { NextRequest, NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/csrf";
import { getRequestOrigin, handleRouteError, parseJsonBody } from "@/lib/http";
import { getClientIpFromHeaders } from "@/lib/rate-limit";
import { forgotPasswordSchema } from "@/lib/validations";
import { requestPasswordReset } from "@/services/auth-service";

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const body = await parseJsonBody(request, forgotPasswordSchema);
    const ipAddress = getClientIpFromHeaders(request.headers);

    const delivery = await requestPasswordReset(
      body.email,
      ipAddress,
      getRequestOrigin(request)
    );

    if (delivery && !delivery.sent && delivery.errorCode !== "TEST_MODE") {
      const errorMessage =
        delivery.errorCode === "EMAIL_CONFIG_ERROR"
          ? "Password reset email could not be sent: outbound sender configuration is missing or not production-verified."
          : delivery.errorCode === "DOMAIN_NOT_VERIFIED"
            ? "Password reset email could not be delivered because the configured Resend sender domain is not verified for external recipients."
            : delivery.errorCode === "NOT_CONFIGURED"
              ? "Email delivery is not configured on this server (missing RESEND_API_KEY)."
              : "Unable to send password reset email right now. Please try again later.";

      return NextResponse.json(
        {
          ok: false,
          error: {
            code: delivery.errorCode ?? "EMAIL_DELIVERY_FAILED",
            message: errorMessage,
          },
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      message:
        "If an active account matches that email, password reset instructions have been sent.",
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
