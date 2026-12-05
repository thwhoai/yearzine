import { NextResponse } from "next/server";
import { z } from "zod";

import { getDefaultPrintTrim } from "@/lib/env";
import { runEditorialPipeline } from "@/lib/pipeline/orchestrator";
import {
  densityPresetSchema,
  printTrimSchema,
  type PipelineStreamEvent,
  type PrintTrim,
} from "@/lib/schema";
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
  trim: printTrimSchema.optional(),
  rawArchiveCount: z.number().int().positive().optional(),
  clientPrepassCutCount: z.number().int().nonnegative().optional(),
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

    const { sessionId, density, rawArchiveCount, clientPrepassCutCount } =
      parsed.data;
    const trim: PrintTrim = parsed.data.trim ?? getDefaultPrintTrim();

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

    const { searchParams } = new URL(request.url);
    const wantsStream =
      searchParams.get("stream") === "1" ||
      request.headers.get("accept")?.includes("application/x-ndjson") === true;

    if (!wantsStream) {
      const bundle = await runEditorialPipeline(session, {
        density,
        trim,
        rawArchiveCount,
        clientPrepassCutCount,
      });
      return NextResponse.json(bundle);
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const sendEvent = (event: PipelineStreamEvent) => {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        };

        try {
          await runEditorialPipeline(session, {
            density,
            trim,
            rawArchiveCount,
            clientPrepassCutCount,
            onEvent: sendEvent,
          });
        } catch (err) {
          const message =
            err instanceof Error
              ? err.message
              : "Failed to generate issue bundle";
          sendEvent({ type: "error", message });
        } finally {
          controller.close();
        }
      },
    });

    return new NextResponse(stream, {
      status: 200,
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to generate issue bundle";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
