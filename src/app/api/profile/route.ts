import { NextRequest, NextResponse } from "next/server";
import { writeAuditLog } from "@/lib/audit";
import { requireAuth } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { AppError } from "@/lib/errors";
import { handleRouteError, parseJsonBody } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { getClientIpFromHeaders } from "@/lib/rate-limit";
import { hashPassword, verifyPassword } from "@/lib/security";
import { changePasswordSchema } from "@/lib/validations";
import { getUserById } from "@/services/user-service";

export async function GET() {
  try {
    const auth = await requireAuth();
    const profile = await getUserById(auth.user, auth.user.id);
    return NextResponse.json({ profile });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const auth = await requireAuth();
    const body = await parseJsonBody(request, changePasswordSchema);
    const ipAddress = getClientIpFromHeaders(request.headers);

    const user = await prisma.user.findUniqueOrThrow({
      where: { id: auth.user.id },
      select: { id: true, passwordHash: true },
    });

    const matches = await verifyPassword(body.currentPassword, user.passwordHash);
    if (!matches) {
      throw new AppError(
        "Current password is incorrect.",
        400,
        "INVALID_CURRENT_PASSWORD"
      );
    }

    const nextHash = await hashPassword(body.newPassword);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: nextHash, passwordSetAt: new Date() },
    });

    await writeAuditLog({
      actorId: user.id,
      action: "PASSWORD_CHANGED",
      targetType: "USER",
      targetId: user.id,
      ipAddress,
    });

    return NextResponse.json({
      ok: true,
      message: "Password updated successfully.",
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
