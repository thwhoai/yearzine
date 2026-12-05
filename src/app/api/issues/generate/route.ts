import { NextResponse } from "next/server";
import { z } from "zod";

import { buildBaselineIssueBundle } from "@/lib/pipeline/baseline-planner";
import { densityPresetSchema, printTrimSchema } from "@/lib/schema";
import {
  DEMO_SESSION_ID,
  ensureDemoSession,
  getSessionRecord,
} from "@/lib/session-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const generateRequestSchema = z.object({
  sessionId: z.string().min(1),
  density: densityPresetSchema.default("editorial"),
  trim: printTrimSchema.default("a4"),
});

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = generateRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid generate request body",
          issues: parsed.error.issues,
        },
        { status: 400 },
      );
    }

    const { sessionId, density, trim } = parsed.data;
    const session =
      sessionId === DEMO_SESSION_ID
        ? await ensureDemoSession()
        : await getSessionRecord(sessionId);

    if (!session) {
      return NextResponse.json(
        { error: `Session '${sessionId}' not found` },
        { status: 404 },
      );
    }

    if (session.photos.length === 0) {
      return NextResponse.json(
        { error: "Session has no ingested photos yet" },
        { status: 400 },
      );
    }

    const bundle = await buildBaselineIssueBundle(session, { density, trim });
    return NextResponse.json(bundle);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to generate issue bundle";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
