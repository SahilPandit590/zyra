import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { handleRouteError } from "@/lib/http";
import { recordHeartbeat } from "@/services/attendance-service";

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const auth = await requireAuth();
    const result = await recordHeartbeat(auth.user.id);
    return NextResponse.json(result);
  } catch (error) {
    return handleRouteError(error);
  }
}
