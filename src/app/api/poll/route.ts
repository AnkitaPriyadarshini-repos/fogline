import { NextResponse } from "next/server";
import { pollAllViaEventBridge } from "@/lib/store";
import { verifyMutatingRequest } from "@/lib/webhook-auth";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const auth = verifyMutatingRequest({
      rawBody,
      signatureHeader: request.headers.get("x-fogline-signature"),
      uiTokenHeader: request.headers.get("x-fogline-ui-token"),
      secret: process.env.WEBHOOK_SECRET,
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
