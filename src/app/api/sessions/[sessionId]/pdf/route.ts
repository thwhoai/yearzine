import { NextResponse } from "next/server";
import { z } from "zod";

import { renderPrintRouteToPdf } from "@/lib/pdf";
import { issueBundleSchema, printTrimSchema } from "@/lib/schema";
import {
  DEMO_SESSION_ID,
  ensureDemoSession,
  getSessionRecord,
  rehydrateSessionForPdf,
} from "@/lib/session-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const pdfRequestSchema = z.object({
  bundle: issueBundleSchema.optional(),
  trim: printTrimSchema.optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ sessionId: string }> },
) {
  try {
    const { sessionId } = await context.params;
    const rawBody = await request.json().catch(() => ({}));
    const parsed = pdfRequestSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid PDF export payload", issues: parsed.error.issues },
        { status: 400 },
      );
    }

    let bundle = parsed.data.bundle;
    if (!bundle) {
      const session =
        sessionId === DEMO_SESSION_ID
          ? ((await getSessionRecord(sessionId)) ?? (await ensureDemoSession()))
          : await getSessionRecord(sessionId);
      bundle = session?.bundle ?? undefined;
    }

    if (!bundle) {
      return NextResponse.json(
        { error: `No issue bundle available for session '${sessionId}'` },
        { status: 404 },
      );
    }

    const trim = parsed.data.trim ?? bundle.issuePlan.trim;
    const bundleToRender = issueBundleSchema.parse({
      ...bundle,
      sessionId,
      issuePlan: {
        ...bundle.issuePlan,
        trim,
      },
    });

    await rehydrateSessionForPdf(sessionId, bundleToRender);
    const pdfBuffer = await renderPrintRouteToPdf(sessionId, { trim });

    const fileName = `yearzine-${bundleToRender.issuePlan.year}-${trim}.pdf`;
    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to render 300-DPI print PDF";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
