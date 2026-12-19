import { NextResponse } from "next/server";
import { createTrip, getStoreSnapshot } from "@/lib/store";
import type { CreateTripInput } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const snapshot = await getStoreSnapshot();
    return NextResponse.json(
      {
        mode: snapshot.mode,
        region: snapshot.region,
        count: snapshot.trips.length,
        lastPolledAt: snapshot.lastPolledAt,
        trips: snapshot.trips,
        alertLog: snapshot.alertLog,
        serviceHealth: snapshot.serviceHealth,
      },
      { status: 200 }
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to load trips",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Partial<CreateTripInput>;

    if (
      !body.leg1TrainNumber ||
      !body.leg2TrainNumber ||
      !body.fromCode ||
      !body.transferCode ||
      !body.toCode ||
      !body.leg1ScheduledArr ||
      !body.leg2ScheduledDep
    ) {
      return NextResponse.json(
        { error: "Missing required train corridor or schedule fields." },
        { status: 400 }
      );
    }

    const leg1ArrMs = Date.parse(body.leg1ScheduledArr);
    const leg2DepMs = Date.parse(body.leg2ScheduledDep);
    if (Number.isNaN(leg1ArrMs) || Number.isNaN(leg2DepMs)) {
      return NextResponse.json(
        { error: "Invalid ISO timestamp format for leg times." },
        { status: 400 }
      );
    }

    const result = await createTrip({
      leg1TrainNumber: body.leg1TrainNumber,
      leg1TrainName: body.leg1TrainName || `Train ${body.leg1TrainNumber}`,
      fromCode: body.fromCode,
      fromName: body.fromName || body.fromCode,
      transferCode: body.transferCode,
      transferName: body.transferName || body.transferCode,
      leg1ScheduledDep:
        body.leg1ScheduledDep ||
        new Date(leg1ArrMs - 8 * 60 * 60_000).toISOString(),
      leg1ScheduledArr: body.leg1ScheduledArr,
      leg1Platform: body.leg1Platform || "PF-01",
      leg2TrainNumber: body.leg2TrainNumber,
      leg2TrainName: body.leg2TrainName || `Train ${body.leg2TrainNumber}`,
      toCode: body.toCode,
      toName: body.toName || body.toCode,
      leg2ScheduledDep: body.leg2ScheduledDep,
      leg2ScheduledArr:
        body.leg2ScheduledArr ||
        new Date(leg2DepMs + 7 * 60 * 60_000).toISOString(),
      leg2Platform: body.leg2Platform || "PF-02",
      stationTransferMin: Number(body.stationTransferMin ?? 20),
      personalBufferMin: Number(body.personalBufferMin ?? 15),
      initialDelayMin: Number(body.initialDelayMin ?? 10),
      fogCorridorLevel: body.fogCorridorLevel || "MODERATE",
      alertEmail: body.alertEmail || "(configured sandbox SNS recipient)",
    });

    const snapshot = await getStoreSnapshot();

    return NextResponse.json(
      {
        ...result,
        snapshot,
      },
      { status: 201 }
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to create trip",
      },
      { status: 500 }
    );
  }
}
