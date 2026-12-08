import {
  Department,
  TaskCategory,
  TaskPriority,
  TaskStatus,
} from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { AppError } from "@/lib/errors";
import { handleRouteError, parseJsonBody } from "@/lib/http";
import { getClientIpFromHeaders } from "@/lib/rate-limit";
import { createTaskSchema } from "@/lib/validations";
import { createTask, listTasks } from "@/services/task-service";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const { searchParams } = request.nextUrl;

    const departmentParam = searchParams.get("department");
    const statusParam = searchParams.get("status");
    const priorityParam = searchParams.get("priority");
    const categoryParam = searchParams.get("category");
    const assignedToId = searchParams.get("assignedToId") ?? undefined;
    const projectId = searchParams.get("projectId") ?? undefined;
    const overdue = searchParams.get("overdue") === "true";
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
      !Object.values(TaskStatus).includes(statusParam as TaskStatus)
    ) {
      throw new AppError("Invalid status filter.", 400, "INVALID_FILTER");
    }
    if (
      priorityParam &&
      !Object.values(TaskPriority).includes(priorityParam as TaskPriority)
    ) {
      throw new AppError("Invalid priority filter.", 400, "INVALID_FILTER");
    }
    if (
      categoryParam &&
      !Object.values(TaskCategory).includes(categoryParam as TaskCategory)
    ) {
      throw new AppError("Invalid category filter.", 400, "INVALID_FILTER");
    }

    const result = await listTasks(auth.user, {
      department: departmentParam as Department | undefined,
      status: statusParam as TaskStatus | undefined,
      priority: priorityParam as TaskPriority | undefined,
      category: categoryParam as TaskCategory | undefined,
      assignedToId,
      projectId,
      overdue,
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
    const body = await parseJsonBody(request, createTaskSchema);
    const ipAddress = getClientIpFromHeaders(request.headers);

    const task = await createTask(auth.user, body, ipAddress);
    return NextResponse.json({ task }, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}
