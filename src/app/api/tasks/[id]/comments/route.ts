import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { handleRouteError, parseJsonBody } from "@/lib/http";
import { taskCommentSchema } from "@/lib/validations";
import { addTaskComment } from "@/services/task-service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const auth = await requireAuth();
    const { id } = await context.params;
    const body = await parseJsonBody(request, taskCommentSchema);

    const activity = await addTaskComment(auth.user, id, body.message);
    return NextResponse.json({ activity }, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}
