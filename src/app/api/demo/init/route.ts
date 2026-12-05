import { NextResponse } from "next/server";

import { ensureDemoSession } from "@/lib/session-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const session = await ensureDemoSession();
    return NextResponse.json({
      sessionId: session.sessionId,
      photos: session.photos,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to initialize demo session";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
