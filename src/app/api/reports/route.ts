import { Department } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { handleRouteError } from "@/lib/http";
import { getReportsData } from "@/services/dashboard-service";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const departmentParam = request.nextUrl.searchParams.get("department");

    if (
      departmentParam &&
      !Object.values(Department).includes(departmentParam as Department)
    ) {
      throw new AppError("Invalid department filter.", 400, "INVALID_FILTER");
    }

    const report = await getReportsData(
      auth.user,
      departmentParam as Department | undefined
    );
    return NextResponse.json(report);
  } catch (error) {
    return handleRouteError(error);
  }
}
