import { Department, ProjectStatus } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { AppError } from "@/lib/errors";
import { handleRouteError, parseJsonBody } from "@/lib/http";
import { getClientIpFromHeaders } from "@/lib/rate-limit";
import { createProjectSchema } from "@/lib/validations";
import { createProject, listProjects } from "@/services/project-service";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const { searchParams } = request.nextUrl;

    const departmentParam = searchParams.get("department");
    const statusParam = searchParams.get("status");
    const search = searchParams.get("search") ?? undefined;
    const page = Number.parseInt(searchParams.get("page") ?? "1", 10) || 1;
    const pageSize =
      Number.parseInt(searchParams.get("pageSize") ?? "20", 10) || 20;

    if (
      departmentParam &&
      !Object.values(Department).includes(departmentParam as Department)
    ) {
      throw new AppError("Invalid department filter.", 400, "INVALID_FILTER");
    }
    if (
      statusParam &&
      !Object.values(ProjectStatus).includes(statusParam as ProjectStatus)
    ) {
      throw new AppError("Invalid status filter.", 400, "INVALID_FILTER");
    }

    const result = await listProjects(auth.user, {
      department: departmentParam as Department | undefined,
      status: statusParam as ProjectStatus | undefined,
      search,
      page,
      pageSize,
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
    const body = await parseJsonBody(request, createProjectSchema);
    const ipAddress = getClientIpFromHeaders(request.headers);

    const project = await createProject(auth.user, body, ipAddress);
    return NextResponse.json({ project }, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}
