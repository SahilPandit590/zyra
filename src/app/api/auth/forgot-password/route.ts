import { NextRequest, NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/csrf";
import { formatEmailDeliveryErrorMessage } from "@/lib/email";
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
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: delivery.errorCode ?? "EMAIL_DELIVERY_FAILED",
            message: formatEmailDeliveryErrorMessage(delivery.errorCode),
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
