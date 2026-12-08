import { Department } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { handleRouteError } from "@/lib/http";
import { listWorkSessions } from "@/services/attendance-service";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const { searchParams } = request.nextUrl;

    const departmentParam = searchParams.get("department");
    const userId = searchParams.get("userId") ?? undefined;
    const activeOnly = searchParams.get("activeOnly") === "true";
    const page = Number.parseInt(searchParams.get("page") ?? "1", 10) || 1;
    const pageSize =
      Number.parseInt(searchParams.get("pageSize") ?? "20", 10) || 20;

    if (
      departmentParam &&
      !Object.values(Department).includes(departmentParam as Department)
    ) {
      throw new AppError("Invalid department filter.", 400, "INVALID_FILTER");
    }

    const result = await listWorkSessions(auth.user, {
      department: departmentParam as Department | undefined,
      userId,
      activeOnly,
      page,
      pageSize,
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleRouteError(error);
  }
}
