import { NextResponse } from "next/server";
import { pollAllViaEventBridge } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const result = await pollAllViaEventBridge();
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to run EventBridge poll",
      },
      { status: 500 }
    );
  }
}
