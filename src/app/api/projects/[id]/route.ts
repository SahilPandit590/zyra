import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { handleRouteError, parseJsonBody } from "@/lib/http";
import { getClientIpFromHeaders } from "@/lib/rate-limit";
import { updateProjectSchema } from "@/lib/validations";
import { getProjectById, updateProject } from "@/services/project-service";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuth();
    const { id } = await context.params;
    const project = await getProjectById(auth.user, id);
    return NextResponse.json({ project });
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
    const body = await parseJsonBody(request, updateProjectSchema);
    const ipAddress = getClientIpFromHeaders(request.headers);

    const project = await updateProject(auth.user, id, body, ipAddress);
    return NextResponse.json({ project });
  } catch (error) {
    return handleRouteError(error);
  }
}
