import { NextResponse } from "next/server";
import { getStoreSnapshot, simulateTripDelay } from "@/lib/store";

export const dynamic = "force-dynamic";

interface SimulateBody {
  tripId?: string;
  deltaMin?: number;
  reset?: boolean;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as SimulateBody;

    if (!body.tripId) {
      return NextResponse.json(
        { error: "tripId is required." },
        { status: 400 }
      );
    }

    const result = await simulateTripDelay({
      tripId: body.tripId,
      deltaMin: typeof body.deltaMin === "number" ? body.deltaMin : 0,
      reset: Boolean(body.reset),
    });

    const snapshot = await getStoreSnapshot();

    return NextResponse.json(
      {
        ...result,
        snapshot,
      },
      { status: 200 }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Simulation failed";
    const status = message.includes("not found") ? 404 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
