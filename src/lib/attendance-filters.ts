import { Department } from "@prisma/client";
import { AppError } from "@/lib/errors";
import { AttendanceStatusFilter } from "@/services/attendance-service";

const VALID_STATUS_FILTERS: readonly AttendanceStatusFilter[] = [
  "ACTIVE",
  "CLOSED",
  "ONLINE",
  "RECENTLY_ACTIVE",
  "OFFLINE",
];

export function parseAttendanceFilters(searchParams: URLSearchParams) {
  const departmentParam = searchParams.get("department");
  const userId = searchParams.get("userId") ?? undefined;
  const search = searchParams.get("search") ?? undefined;
  const from = searchParams.get("from") ?? undefined;
  const to = searchParams.get("to") ?? undefined;
  const statusParam = searchParams.get("status");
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
    !VALID_STATUS_FILTERS.includes(statusParam as AttendanceStatusFilter)
  ) {
    throw new AppError("Invalid status filter.", 400, "INVALID_FILTER");
  }

  return {
    department: departmentParam as Department | undefined,
    userId,
    search,
    from,
    to,
    status: statusParam as AttendanceStatusFilter | undefined,
    page,
    pageSize,
  };
}
