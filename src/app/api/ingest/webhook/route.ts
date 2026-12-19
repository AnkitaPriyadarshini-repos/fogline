import { NextResponse } from "next/server";
import { buildCapLimit429Response } from "@/lib/rate-limit";
import {
  enforceRouteRateLimit,
  getStoreSnapshot,
  ingestExternalWebhook,
} from "@/lib/store";
import type { IngestionSource } from "@/lib/types";
import { verifyWebhookSignature } from "@/lib/webhook-auth";

export const dynamic = "force-dynamic";

interface WebhookBody {
  trainNo?: string;
  stationCode?: string;
  delayMin?: number;
  visibilityMeters?: number;
  source?: string;
}

const ALLOWED_SOURCES = new Set<IngestionSource>([
  "NTES",
  "RailYatri",
  "IMD_WEBHOOK",
]);

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const auth = verifyWebhookSignature({
      rawBody,
      signatureHeader: request.headers.get("x-fogline-signature"),
      secret: process.env.WEBHOOK_SECRET,
    });

    if (!auth.ok) {
      return NextResponse.json(
        {
          error: auth.reason ?? "Invalid webhook signature.",
          webhookAuth: auth.webhookAuth,
        },
        { status: auth.status }
      );
    }

    const rate = await enforceRouteRateLimit({
      headers: request.headers,
      uiToken: request.headers.get("x-fogline-signature"),
      routeGroup: "webhook",
      limitPerMinute: 20,
    });
    if (!rate.allowed) {
      return buildCapLimit429Response({
        retryAfterSec: rate.retryAfterSec,
        kind: "rate",
      });
    }

    let body: WebhookBody;
    try {
      body = JSON.parse(rawBody) as WebhookBody;
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON payload." },
        { status: 400 }
      );
    }

    if (
      !body.trainNo ||
      !body.stationCode ||
      typeof body.delayMin !== "number" ||
      Number.isNaN(body.delayMin)
    ) {
      return NextResponse.json(
        {
          error:
            "trainNo, stationCode, and numeric delayMin are required for webhook ingestion.",
        },
        { status: 400 }
      );
    }

    const source: IngestionSource =
      body.source && ALLOWED_SOURCES.has(body.source as IngestionSource)
        ? (body.source as IngestionSource)
        : "NTES";

    const result = await ingestExternalWebhook({
      trainNo: body.trainNo,
      stationCode: body.stationCode,
      delayMin: body.delayMin,
      visibilityMeters:
        typeof body.visibilityMeters === "number" &&
        !Number.isNaN(body.visibilityMeters)
          ? body.visibilityMeters
          : undefined,
      source,
      webhookAuth: auth.webhookAuth,
    });

    const snapshot = await getStoreSnapshot();

    if (result.publishCapReached) {
      return buildCapLimit429Response({
        retryAfterSec: result.retryAfterSec ?? 3600,
        resetAt: result.resetAt,
        kind: "cap",
        extraBody: {
          ok: false,
          source: result.source,
          mode: result.mode,
          webhookAuth: auth.webhookAuth,
          matchedTripId: result.trip.id,
          trip: result.trip,
          alertEntry: result.alertEntry,
          executionTrace: result.executionTrace,
          snapshot,
        },
      });
    }

    return NextResponse.json(
      {
        ok: true,
        source: result.source,
        mode: result.mode,
        webhookAuth: auth.webhookAuth,
        matchedTripId: result.trip.id,
        trip: result.trip,
        alertEntry: result.alertEntry,
        executionTrace: result.executionTrace,
        snapshot,
      },
      { status: 200 }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Webhook ingestion failed";
    const status = message.includes("No monitored corridor matched")
      ? 404
      : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
