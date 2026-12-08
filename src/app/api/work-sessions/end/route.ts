import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { handleRouteError, parseJsonBody } from "@/lib/http";
import { endWorkSessionSchema } from "@/lib/validations";
import { endWorkSession } from "@/services/attendance-service";

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const auth = await requireAuth();
    const body = await parseJsonBody(request, endWorkSessionSchema);

    const workSession = await endWorkSession(auth.user, body);
    return NextResponse.json({ workSession });
  } catch (error) {
    return handleRouteError(error);
  }
}
