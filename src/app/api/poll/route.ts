import { NextResponse } from "next/server";
import { buildCapLimit429Response } from "@/lib/rate-limit";
import { enforceRouteRateLimit, pollAllViaEventBridge } from "@/lib/store";
import { verifyMutatingRequest } from "@/lib/webhook-auth";

export const dynamic = "force-dynamic";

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
          error: auth.reason ?? "Unauthorized poll request.",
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
