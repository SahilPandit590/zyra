import { Department, UserRole } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { AppError } from "@/lib/errors";
import { getRequestOrigin, handleRouteError, parseJsonBody } from "@/lib/http";
import { getClientIpFromHeaders } from "@/lib/rate-limit";
import { createUserSchema } from "@/lib/validations";
import { createUser, listUsers } from "@/services/user-service";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const { searchParams } = request.nextUrl;

    const departmentParam = searchParams.get("department");
    const roleParam = searchParams.get("role");
    const isActiveParam = searchParams.get("isActive");
    const search = searchParams.get("search") ?? undefined;
    const pageParam = searchParams.get("page");
    const pageSizeParam = searchParams.get("pageSize");

    let department: Department | undefined;
    if (departmentParam) {
      if (!Object.values(Department).includes(departmentParam as Department)) {
        throw new AppError("Invalid department filter.", 400, "INVALID_FILTER");
      }
      department = departmentParam as Department;
    }

    let role: UserRole | undefined;
    if (roleParam) {
      if (!Object.values(UserRole).includes(roleParam as UserRole)) {
        throw new AppError("Invalid role filter.", 400, "INVALID_FILTER");
      }
      role = roleParam as UserRole;
    }

    let isActive: boolean | undefined;
    if (isActiveParam === "true") isActive = true;
    else if (isActiveParam === "false") isActive = false;

    const page = pageParam ? Number.parseInt(pageParam, 10) : 1;
    const pageSize = pageSizeParam ? Number.parseInt(pageSizeParam, 10) : 20;

    const result = await listUsers(auth.user, {
      department,
      role,
      isActive,
      search,
      page: Number.isFinite(page) ? page : 1,
      pageSize: Number.isFinite(pageSize) ? pageSize : 20,
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const auth = await requireAuth();
    const body = await parseJsonBody(request, createUserSchema);
    const ipAddress = getClientIpFromHeaders(request.headers);
    const requestOrigin = getRequestOrigin(request);

    const result = await createUser(auth.user, body, ipAddress, requestOrigin);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}
