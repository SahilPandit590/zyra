import { NextRequest, NextResponse } from "next/server";
import { parseAttendanceFilters } from "@/lib/attendance-filters";
import { requireAuth } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import { listAttendance } from "@/services/attendance-service";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const filters = parseAttendanceFilters(request.nextUrl.searchParams);
    const result = await listAttendance(auth.user, filters);
    return NextResponse.json(result);
  } catch (error) {
    return handleRouteError(error);
  }
}
