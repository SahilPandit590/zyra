import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";

export async function GET() {
  try {
    const auth = await requireAuth();
    return NextResponse.json({ user: auth.user });
  } catch (error) {
    return handleRouteError(error);
  }
}
