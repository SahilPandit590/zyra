import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { handleRouteError, parseJsonBody } from "@/lib/http";
import { getClientIpFromHeaders } from "@/lib/rate-limit";
import { updateTaskSchema } from "@/lib/validations";
import { getTaskById, updateTask } from "@/services/task-service";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuth();
    const { id } = await context.params;
    const task = await getTaskById(auth.user, id);
    return NextResponse.json({ task });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const auth = await requireAuth();
    const { id } = await context.params;
    const body = await parseJsonBody(request, updateTaskSchema);
    const ipAddress = getClientIpFromHeaders(request.headers);

    const task = await updateTask(auth.user, id, body, ipAddress);
    return NextResponse.json({ task });
  } catch (error) {
    return handleRouteError(error);
  }
}
