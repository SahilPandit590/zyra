import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import { listDepartmentsSummary } from "@/services/user-service";

export async function GET() {
  try {
    const auth = await requireAuth();
    const departments = await listDepartmentsSummary(auth.user);
    return NextResponse.json({ departments });
  } catch (error) {
    return handleRouteError(error);
  }
}
