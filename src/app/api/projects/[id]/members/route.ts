import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { handleRouteError, parseJsonBody } from "@/lib/http";
import { getClientIpFromHeaders } from "@/lib/rate-limit";
import { projectMemberSchema } from "@/lib/validations";
import {
  addProjectMember,
  removeProjectMember,
} from "@/services/project-service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const auth = await requireAuth();
    const { id } = await context.params;
    const body = await parseJsonBody(request, projectMemberSchema);
    const ipAddress = getClientIpFromHeaders(request.headers);

    const member = await addProjectMember(auth.user, id, body.userId, ipAddress);
    return NextResponse.json({ member }, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const auth = await requireAuth();
    const { id } = await context.params;
    const body = await parseJsonBody(request, projectMemberSchema);
    const ipAddress = getClientIpFromHeaders(request.headers);

    await removeProjectMember(auth.user, id, body.userId, ipAddress);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
