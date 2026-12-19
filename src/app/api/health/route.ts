import { NextResponse } from "next/server";
import { getHealthStatus } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(getHealthStatus(), { status: 200 });
}
