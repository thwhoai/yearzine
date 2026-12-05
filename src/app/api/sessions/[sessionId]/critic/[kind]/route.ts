import { NextResponse } from "next/server";

import { readCriticScreenshot } from "@/lib/session-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ sessionId: string; kind: string }> },
) {
  try {
    const { sessionId, kind } = await context.params;
    if (kind !== "before" && kind !== "after") {
      return NextResponse.json(
        { error: "Critic screenshot kind must be 'before' or 'after'" },
        { status: 400 },
      );
    }

    const png = await readCriticScreenshot(sessionId, kind);
    if (!png) {
      return new NextResponse("Critic screenshot not found", { status: 404 });
    }

    return new NextResponse(new Uint8Array(png), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to read critic screenshot";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
