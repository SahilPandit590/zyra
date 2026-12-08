import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { handleRouteError, parseJsonBody } from "@/lib/http";
import { startWorkSessionSchema } from "@/lib/validations";
import { startWorkSession } from "@/services/attendance-service";

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const auth = await requireAuth();
    const body = await parseJsonBody(request, startWorkSessionSchema);

    const workSession = await startWorkSession(auth.user, body);
    return NextResponse.json({ workSession }, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}
