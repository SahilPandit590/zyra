import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { handleRouteError, parseJsonBody } from "@/lib/http";
import { getClientIpFromHeaders } from "@/lib/rate-limit";
import { updateUserSchema } from "@/lib/validations";
import { getUserById, updateUser } from "@/services/user-service";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuth();
    const { id } = await context.params;
    const user = await getUserById(auth.user, id);
    return NextResponse.json({ user });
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
    const body = await parseJsonBody(request, updateUserSchema);
    const ipAddress = getClientIpFromHeaders(request.headers);

    const user = await updateUser(auth.user, id, body, ipAddress);
    return NextResponse.json({ user });
  } catch (error) {
    return handleRouteError(error);
  }
}
