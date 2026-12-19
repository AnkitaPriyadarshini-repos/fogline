import { NextResponse } from "next/server";
import { buildCapLimit429Response } from "@/lib/rate-limit";
import {
  createTrip,
  enforceRouteRateLimit,
  getStoreSnapshot,
} from "@/lib/store";
import type { CreateTripInput } from "@/lib/types";
import { verifyMutatingRequest } from "@/lib/webhook-auth";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const snapshot = await getStoreSnapshot();
    return NextResponse.json(
      {
        mode: snapshot.mode,
        region: snapshot.region,
        count: snapshot.trips.length,
        scenarioAnchoredAt: snapshot.scenarioAnchoredAt,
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
    const rawBody = await request.text();
    const uiToken = request.headers.get("x-fogline-ui-token");
    const secret = uiToken
      ? process.env.UI_ACTION_SECRET || process.env.WEBHOOK_SECRET
      : process.env.WEBHOOK_SECRET;
    const auth = verifyMutatingRequest({
      rawBody,
      signatureHeader: request.headers.get("x-fogline-signature"),
      uiTokenHeader: uiToken,
      secret,
    });
    if (!auth.ok) {
      return NextResponse.json(
        {
          error: auth.reason ?? "Unauthorized trip creation request.",
          webhookAuth: auth.webhookAuth,
        },
        { status: 401 }
      );
    }

    const rate = await enforceRouteRateLimit({
      headers: request.headers,
      uiToken,
      routeGroup: "ui-action",
      limitPerMinute: 8,
    });
    if (!rate.allowed) {
      return buildCapLimit429Response({
        retryAfterSec: rate.retryAfterSec,
        kind: "rate",
      });
    }

    let body: Partial<CreateTripInput>;
    try {
      body = (rawBody ? JSON.parse(rawBody) : {}) as Partial<CreateTripInput>;
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON payload." },
        { status: 400 }
      );
    }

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

    if (result.publishCapReached) {
      return buildCapLimit429Response({
        retryAfterSec: result.retryAfterSec ?? 3600,
        resetAt: result.resetAt,
        kind: "cap",
        extraBody: {
          ...result,
          snapshot,
        },
      });
    }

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
