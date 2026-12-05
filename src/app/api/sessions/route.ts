import { NextResponse } from "next/server";

import { createEmptySession } from "@/lib/session-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const session = await createEmptySession();
    return NextResponse.json({
      sessionId: session.sessionId,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to create session";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
