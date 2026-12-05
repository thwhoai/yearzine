import { NextResponse } from "next/server";
import { z } from "zod";

import {
  issueBundleSchema,
  issuePlanSchema,
  printTrimSchema,
} from "@/lib/schema";
import {
  DEMO_SESSION_ID,
  ensureDemoSession,
  getSessionRecord,
  saveSessionRecord,
} from "@/lib/session-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const spreadPatchSchema = z.object({
  headline: z.string().optional(),
  subheadline: z.string().optional(),
  note: z.string().optional(),
  chapterLabel: z.string().optional(),
  captionUpdate: z
    .object({
      photoId: z.string().min(1),
      caption: z.string(),
    })
    .optional(),
});

const patchBundleBodySchema = z.object({
  issuePlan: issuePlanSchema.optional(),
  spreadId: z.string().min(1).optional(),
  patch: spreadPatchSchema.optional(),
  trim: printTrimSchema.optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ sessionId: string }> },
) {
  try {
    const { sessionId } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = patchBundleBodySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid bundle patch payload", issues: parsed.error.issues },
        { status: 400 },
      );
    }

    const session =
      sessionId === DEMO_SESSION_ID
        ? ((await getSessionRecord(sessionId)) ?? (await ensureDemoSession()))
        : await getSessionRecord(sessionId);

    if (!session || !session.bundle) {
      return NextResponse.json(
        { error: `No active issue bundle found for session '${sessionId}'` },
        { status: 404 },
      );
    }

    let nextPlan = parsed.data.issuePlan ?? session.bundle.issuePlan;

    if (parsed.data.trim) {
      nextPlan = {
        ...nextPlan,
        trim: parsed.data.trim,
      };
    }

    if (parsed.data.spreadId && parsed.data.patch) {
      const { spreadId, patch } = parsed.data;
      nextPlan = {
        ...nextPlan,
        spreads: nextPlan.spreads.map((sp) => {
          if (sp.id !== spreadId) return sp;
          const nextCaptions = patch.captionUpdate
            ? {
                ...sp.captions,
                [patch.captionUpdate.photoId]: patch.captionUpdate.caption,
              }
            : sp.captions;

          return {
            ...sp,
            ...(patch.headline !== undefined ? { headline: patch.headline } : {}),
            ...(patch.subheadline !== undefined
              ? { subheadline: patch.subheadline }
              : {}),
            ...(patch.note !== undefined ? { note: patch.note } : {}),
            ...(patch.chapterLabel !== undefined
              ? { chapterLabel: patch.chapterLabel }
              : {}),
            captions: nextCaptions,
          };
        }),
      };
    }

    const updatedBundle = issueBundleSchema.parse({
      ...session.bundle,
      issuePlan: nextPlan,
    });

    await saveSessionRecord({
      ...session,
      bundle: updatedBundle,
    });

    return NextResponse.json(updatedBundle);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to persist bundle edits";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
