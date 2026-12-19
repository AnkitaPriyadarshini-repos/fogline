import { NextResponse } from "next/server";
import { enforceRouteRateLimit, reanchorScenarioClock } from "@/lib/store";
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
          error: auth.reason ?? "Unauthorized re-anchor request.",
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
      return NextResponse.json(
        {
          error: `Demo alert cap reached. Alerts resume at ${new Date(Date.now() + rate.retryAfterSec * 1000).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false })} IST`,
          rateLimited: true,
          resetAt: new Date(Date.now() + rate.retryAfterSec * 1000).toISOString(),
        },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSec) },
        }
      );
    }

    const result = await reanchorScenarioClock();
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to re-anchor scenario clock",
      },
      { status: 500 }
    );
  }
}
