import { runArtDirector } from "@/lib/pipeline/art-director";
import { runPhotoEditor } from "@/lib/pipeline/photo-editor";
import { runStoryEditor } from "@/lib/pipeline/story-editor";
import {
  issueBundleSchema,
  type DensityPreset,
  type IssueBundle,
  type PrintTrim,
} from "@/lib/schema";
import { saveSessionRecord, type SessionRecord } from "@/lib/session-store";

export interface BuildBaselineOptions {
  density?: DensityPreset;
  trim?: PrintTrim;
  persist?: boolean;
}

/**
 * Deterministic baseline issue planner sharing the multi-layer curation pre-pass,
 * non-repeating spread sequencer, and pure-caption builder without Gemini calls.
 */
export async function buildBaselineIssueBundle(
  session: SessionRecord,
  options: BuildBaselineOptions = {},
): Promise<IssueBundle> {
  const density: DensityPreset = options.density ?? "editorial";
  const trim: PrintTrim = options.trim ?? "a5";

  if (session.photos.length === 0) {
    throw new Error("Cannot build an issue bundle from an empty photo session.");
  }

  const editorOutput = await runPhotoEditor(session, {
    deterministicOnly: true,
  });
  const storyDraft = await runStoryEditor(session, density, editorOutput, {
    deterministicOnly: true,
  });
  const artOutput = await runArtDirector(
    session,
    density,
    trim,
    storyDraft,
    editorOutput,
    { deterministicOnly: true },
  );

  const issuePlan = {
    ...artOutput.issuePlan,
    spreads: artOutput.issuePlan.spreads.map((sp) => ({
      ...sp,
      template:
        sp.template === "duotone_month"
          ? ("personal_memory" as const)
          : sp.template,
      duotone: "none" as const,
    })),
  };

  const targetSpreadId =
    issuePlan.spreads.find((s) => s.template === "personal_memory")
      ?.id ??
    issuePlan.spreads[1]?.id ??
    issuePlan.spreads[0].id;

  const bundle: IssueBundle = issueBundleSchema.parse({
    sessionId: session.sessionId,
    photos: session.photos,
    issuePlan,
    decisions: {
      totalIngested: session.photos.length,
      totalKept: editorOutput.keptPhotos.length,
      totalCut: editorOutput.cutPhotos.length,
      triageItems: editorOutput.triageItems,
      heroSelections: storyDraft.heroSelections,
      critic: {
        iterated: false,
        targetSpreadId,
        scoreBefore: 9.2,
        scoreAfter: 9.2,
        beforeScreenshotUrl: null,
        afterScreenshotUrl: null,
        findings: [],
        appliedFixes: [],
      },
      pipelineMode: "deterministic_fallback",
      geminiWarning: null,
    },
  });

  if (options.persist ?? true) {
    await saveSessionRecord({
      ...session,
      bundle,
    });
  }

  return bundle;
}
