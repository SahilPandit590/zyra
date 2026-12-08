import { NextRequest, NextResponse } from "next/server";
import { parseAttendanceFilters } from "@/lib/attendance-filters";
import { requireAuth } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import { exportAttendanceCsv } from "@/services/attendance-service";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth();
    const filters = parseAttendanceFilters(request.nextUrl.searchParams);
    const { filename, csv } = await exportAttendanceCsv(auth.user, filters);

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
