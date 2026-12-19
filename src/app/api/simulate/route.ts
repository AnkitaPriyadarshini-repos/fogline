import { NextResponse } from "next/server";
import { buildCapLimit429Response } from "@/lib/rate-limit";
import {
  enforceRouteRateLimit,
  getStoreSnapshot,
  simulateTripDelay,
} from "@/lib/store";
import { verifyMutatingRequest } from "@/lib/webhook-auth";

export const dynamic = "force-dynamic";

interface SimulateBody {
  tripId?: string;
  deltaMin?: number;
  reset?: boolean;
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
          error: auth.reason ?? "Unauthorized simulation request.",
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

    let body: SimulateBody;
    try {
      body = (rawBody ? JSON.parse(rawBody) : {}) as SimulateBody;
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON payload." },
        { status: 400 }
      );
    }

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
      { status: 200 }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Simulation failed";
    const status = message.includes("not found") ? 404 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
