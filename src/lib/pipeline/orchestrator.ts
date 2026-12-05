import { runArtDirector } from "@/lib/pipeline/art-director";
import { runDesignCritic } from "@/lib/pipeline/design-critic";
import { runPhotoEditor } from "@/lib/pipeline/photo-editor";
import { runStoryEditor } from "@/lib/pipeline/story-editor";
import {
  formatPrintTrim,
  issueBundleSchema,
  type DensityPreset,
  type EditorialDecisions,
  type IssueBundle,
  type PipelineStreamEvent,
  type PrintTrim,
} from "@/lib/schema";
import { saveSessionRecord, type SessionRecord } from "@/lib/session-store";

export interface EditorialPipelineOptions {
  density?: DensityPreset;
  trim?: PrintTrim;
  apiKeyOverride?: string;
  deterministicOnly?: boolean;
  rawArchiveCount?: number;
  clientPrepassCutCount?: number;
  onEvent?: (event: PipelineStreamEvent) => void;
}

/**
 * Coordinates the 4-stage Yearzine editorial pipeline:
 * 1. Photo Editor (curation pre-pass + parallel Gemini Flash triage)
 * 2. Story Editor (chronological chapters + non-repeating spread sequencing)
 * 3. Art Director (hidden seed rhythm + stocks/duotones + DirectionContract)
 * 4. Design Critic (fresh-context Playwright PNG capture + honest visual audit)
 */
export async function runEditorialPipeline(
  session: SessionRecord,
  options: EditorialPipelineOptions = {},
): Promise<IssueBundle> {
  const density: DensityPreset = options.density ?? "editorial";
  const trim: PrintTrim = options.trim ?? "a5";
  const emit = options.onEvent;

  if (session.photos.length === 0) {
    throw new Error("Cannot generate an issue from an empty photo session.");
  }

  const totalIngested = Math.max(
    session.photos.length,
    options.rawArchiveCount ?? 0,
  );
  const extraClientCuts = Math.max(
    0,
    options.clientPrepassCutCount ?? totalIngested - session.photos.length,
  );

  emit?.({
    type: "stage",
    stage: "curating",
    status: "started",
    summary: `Curating ${totalIngested} frames and clustering near-duplicates...`,
  });
  const editorOutput = await runPhotoEditor(session, {
    apiKeyOverride: options.apiKeyOverride,
    deterministicOnly: options.deterministicOnly,
  });
  const totalKept = editorOutput.keptPhotos.length;
  const totalCut = editorOutput.cutPhotos.length + extraClientCuts;
  emit?.({
    type: "stage",
    stage: "curating",
    status: "done",
    summary: `Kept ${totalKept} of ${totalIngested} frames (${totalCut} cut)`,
  });

  emit?.({
    type: "stage",
    stage: "stories",
    status: "started",
    summary: "Editing chronological chapters and spread sequence...",
  });
  const storyDraft = await runStoryEditor(session, density, editorOutput, {
    apiKeyOverride: options.apiKeyOverride,
    deterministicOnly: options.deterministicOnly,
  });
  emit?.({
    type: "stage",
    stage: "stories",
    status: "done",
    summary: `Planned ${storyDraft.spreads.length} spreads (${storyDraft.spreads.length * 2} pages)`,
  });

  emit?.({
    type: "stage",
    stage: "art_direction",
    status: "started",
    summary: "Art-directing paper stocks, duotones, and pacing...",
  });
  const artOutput = await runArtDirector(
    session,
    density,
    trim,
    storyDraft,
    editorOutput,
    {
      apiKeyOverride: options.apiKeyOverride,
      deterministicOnly: options.deterministicOnly,
    },
  );
  const trimLabel = formatPrintTrim(trim);
  emit?.({
    type: "stage",
    stage: "art_direction",
    status: "done",
    summary: `Styled ${density} pacing on ${trimLabel} trim`,
  });

  const priorWarning =
    editorOutput.geminiWarning ??
    storyDraft.geminiWarning ??
    artOutput.geminiWarning ??
    null;

  const anyGemini =
    editorOutput.usedGemini || storyDraft.usedGemini || artOutput.usedGemini;

  const decisionsBase: Omit<EditorialDecisions, "critic"> = {
    totalIngested,
    totalKept,
    totalCut,
    triageItems: editorOutput.triageItems,
    heroSelections: storyDraft.heroSelections,
    pipelineMode: anyGemini ? "gemini" : "deterministic_fallback",
    geminiWarning: priorWarning,
  };

  emit?.({
    type: "stage",
    stage: "critic",
    status: "started",
    summary: "Running fresh-context Design Critic inspection...",
  });
  const criticOutput = await runDesignCritic(
    session,
    artOutput.issuePlan,
    decisionsBase,
    {
      apiKeyOverride: options.deterministicOnly
        ? undefined
        : options.apiKeyOverride,
      skipIfWarning: Boolean(priorWarning),
    },
  );
  emit?.({
    type: "stage",
    stage: "critic",
    status: "done",
    summary: `Critic audit ${criticOutput.critic.scoreBefore.toFixed(1)} → ${criticOutput.critic.scoreAfter.toFixed(1)}`,
  });

  const finalWarning = priorWarning ?? criticOutput.geminiWarning ?? null;
  const finalPipelineMode =
    anyGemini || criticOutput.usedGemini ? "gemini" : "deterministic_fallback";

  const bundle = issueBundleSchema.parse({
    sessionId: session.sessionId,
    photos: session.photos,
    issuePlan: criticOutput.issuePlan,
    decisions: {
      ...decisionsBase,
      critic: criticOutput.critic,
      pipelineMode: finalPipelineMode,
      geminiWarning: finalWarning,
    },
  });

  await saveSessionRecord({
    ...session,
    bundle,
  });

  emit?.({
    type: "complete",
    bundle,
  });

  return bundle;
}
