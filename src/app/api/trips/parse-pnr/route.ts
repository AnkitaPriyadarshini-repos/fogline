import { NextResponse } from "next/server";
import { parsePnrSmsText } from "@/lib/pnr-parser";

export const dynamic = "force-dynamic";

interface ParsePnrBody {
  text?: string;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as ParsePnrBody;

    if (!body.text || typeof body.text !== "string" || !body.text.trim()) {
      return NextResponse.json(
        { error: "Please provide IRCTC PNR SMS or booking text to parse." },
        { status: 400 }
      );
    }

    const result = parsePnrSmsText(body.text);
    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to parse PNR SMS",
      },
      { status: 400 }
    );
  }
}
