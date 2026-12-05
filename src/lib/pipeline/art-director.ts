import { z } from "zod";

import {
  callGeminiJson,
  classifyGeminiError,
  GeminiApiError,
  isGeminiConfigured,
} from "@/lib/gemini";
import type { PhotoEditorOutput } from "@/lib/pipeline/photo-editor";
import {
  collectUniqueCities,
  computeCollapsedDateRange,
  type StoryPlanDraft,
} from "@/lib/pipeline/story-editor";
import {
  chapterColorSchema,
  directionContractSchema,
  type ChapterColor,
  type DensityPreset,
  type DirectionContract,
  type IssuePlan,
  type PrintTrim,
  type SpreadPlan,
} from "@/lib/schema";
import {
  deriveCreativeBriefFromHiddenSeed,
  type CreativeSeedDirectives,
} from "@/lib/seed";
import type { SessionRecord } from "@/lib/session-store";

export interface ArtDirectorOutput {
  issuePlan: IssuePlan;
  usedGemini: boolean;
  geminiWarning: string | null;
}

const geminiArtDirectionSchema = z.object({
  direction: directionContractSchema,
  spreadStyling: z
    .array(
      z.object({
        spreadId: z.string().min(1),
        chapterColor: chapterColorSchema,
      }),
    )
    .optional(),
});

function styleSpreadsDeterministically(
  spreads: SpreadPlan[],
  density: DensityPreset,
  seedBrief: CreativeSeedDirectives,
  isDemo: boolean,
): SpreadPlan[] {
  const palette = seedBrief.paletteOrder;
  let colorIdx = 0;

  return spreads.map((sp, idx) => {
    const pageNumberStart = idx * 2 + 1;
    const safeTemplate =
      sp.template === "duotone_month" ? "personal_memory" : sp.template;

    if (idx === 0) {
      return {
        ...sp,
        template: safeTemplate,
        density,
        chapterColor: "paper",
        duotone: "none",
        pageNumberStart,
      };
    }

    // Preserve calibrated compact demo spread colors while forcing duotone: "none".
    if (isDemo && spreads.length === 8) {
      return {
        ...sp,
        template: safeTemplate,
        duotone: "none",
        pageNumberStart,
      };
    }

    if (safeTemplate === "quiet_spread") {
      return {
        ...sp,
        template: safeTemplate,
        density: "quiet",
        chapterColor: "paper",
        duotone: "none",
        pageNumberStart,
      };
    }

    if (safeTemplate === "personal_memory") {
      return {
        ...sp,
        template: safeTemplate,
        density: density === "loud" ? "editorial" : density,
        chapterColor: "paper",
        duotone: "none",
        pageNumberStart,
      };
    }

    if (safeTemplate === "giant_month_opener") {
      const color: ChapterColor =
        density === "quiet"
          ? "paper"
          : palette[colorIdx++ % palette.length];
      return {
        ...sp,
        template: safeTemplate,
        density: density === "quiet" ? "editorial" : "loud",
        chapterColor: color,
        duotone: "none",
        pageNumberStart,
      };
    }

    // wrapped_index
    const stockColor: ChapterColor =
      density === "quiet"
        ? "paper"
        : density === "loud"
          ? palette[colorIdx++ % palette.length]
          : sp.wrappedVariant === "transit_timeline"
            ? "sky"
            : "paper";

    return {
      ...sp,
      template: safeTemplate,
      density: density === "quiet" ? "editorial" : "loud",
      chapterColor: stockColor,
      duotone: "none",
      pageNumberStart,
    };
  });
}

function buildFallbackDirection(
  session: SessionRecord,
  density: DensityPreset,
  story: StoryPlanDraft,
  editorOutput: PhotoEditorOutput,
  seedBrief: CreativeSeedDirectives,
): DirectionContract {
  const { keptPhotos } = editorOutput;
  const cities = collectUniqueCities(keptPhotos);
  const dateRange = computeCollapsedDateRange(keptPhotos);
  const pageCount = story.spreads.length * 2;
  const placeSummary =
    cities.length > 0 ? cities.slice(0, 4).join(", ") : dateRange;

  const rawThesis =
    cities.length > 0
      ? `${keptPhotos.length} photographs across ${placeSummary} sequenced into ${pageCount} pages.`
      : `${keptPhotos.length} photographs from ${dateRange} sequenced into ${pageCount} pages.`;
  const thesis =
    rawThesis.length <= 140
      ? rawThesis
      : `${keptPhotos.length} photographs from ${dateRange} sequenced into ${pageCount} pages.`.slice(
          0,
          140,
        );

  const pacingDescription =
    density === "loud"
      ? "high-chroma chapter stocks, split condensed openers, and brisk visual rhythm"
      : density === "quiet"
        ? "uncoated archival paper, wide margins, and unhurried pacing"
        : "alternating saturated openers, full-bleed color spreads, and calm paper intervals";

  return {
    thesis,
    ownWorld: `Warm archival paper paired with ${pacingDescription}.`,
    story: session.isDemo
      ? "Moves from summer coastal light and Singapore rain into Kyoto timber, nine shared meals, valley water, and a 24-hour clock."
      : `Traces ${dateRange} across ${story.spreads.length} spreads — balancing lead frames, contact sheets, and breathing room.`,
    skeleton: `${pageCount} pages across ${story.spreads.length} sequential spreads with non-repeating frames and grounded tabular metadata.`,
    form: `Condensed Barlow display headers, Newsreader roman prose, and tabular mono captions — ${seedBrief.leadMood}.`,
  };
}

/**
 * Agent 3: Art Director — derives private seed directives, assigns print stocks/duotones,
 * paginates sequentially, and crafts the 5-part DirectionContract.
 */
export async function runArtDirector(
  session: SessionRecord,
  density: DensityPreset,
  trim: PrintTrim,
  story: StoryPlanDraft,
  editorOutput: PhotoEditorOutput,
  options: { apiKeyOverride?: string; deterministicOnly?: boolean } = {},
): Promise<ArtDirectorOutput> {
  // Hidden 64-char random seed is inspected purely in memory and never exposed.
  const seedBrief = deriveCreativeBriefFromHiddenSeed(density);
  let spreads = styleSpreadsDeterministically(
    story.spreads,
    density,
    seedBrief,
    session.isDemo,
  );
  let direction = buildFallbackDirection(
    session,
    density,
    story,
    editorOutput,
    seedBrief,
  );
  let usedGemini = false;
  let geminiWarning: string | null = null;

  if (
    !options.deterministicOnly &&
    !editorOutput.geminiWarning &&
    !story.geminiWarning &&
    isGeminiConfigured(options.apiKeyOverride)
  ) {
    const spreadBriefs = spreads.map((s) => ({
      id: s.id,
      template: s.template,
      chapterLabel: s.chapterLabel,
      headline: s.headline,
      dateRangeLabel: s.dateRangeLabel,
      photoCount: s.photoIds.length,
    }));

    const systemInstruction = `You are Agent 3 (Art Director) for Yearzine, an independent full-color print photography magazine combining Popeye / Casa Brutus energy with Apartamento paper restraint.
Return JSON matching { "direction": { thesis, ownWorld, story, skeleton, form }, "spreadStyling"?: [{ spreadId, chapterColor }] }.
Rules:
1. Keep direction.thesis to a crisp 1-2 sentence print note (<= 140 chars, zero buzzwords or generic AI hype). Write all fields in natural sentence case, zero ALL-CAPS spam.
2. Incorporate the mood directive naturally without inventing fake events or exposing internal parameters.
3. All spreads are FULL COLOR (never duotone). Keep cover_contents, personal_memory, and quiet_spread on "paper"; assign bold saturated stocks ("canary", "sky", "navy", "rose", "vermilion") to giant_month_opener and wrapped_index.`;

    try {
      const res = await callGeminiJson({
        tier: "pro",
        systemInstruction,
        parts: [
          {
            text: `Density preset: ${density}\nTrim: ${trim}\nCreative mood: ${seedBrief.leadMood}\nPalette order: ${seedBrief.paletteOrder.join(", ")}\nTotal ingested: ${session.photos.length}, kept: ${editorOutput.keptPhotos.length}, cut: ${editorOutput.cutPhotos.length}\nSpreads:\n${JSON.stringify(spreadBriefs)}`,
          },
        ],
        schema: geminiArtDirectionSchema,
        temperature: 0.4,
        timeoutMs: 30000,
        apiKeyOverride: options.apiKeyOverride,
      });

      direction = res.direction;
      usedGemini = true;

      if (!session.isDemo && res.spreadStyling && res.spreadStyling.length > 0) {
        const styleMap = new Map(
          res.spreadStyling.map((s) => [s.spreadId, s]),
        );
        spreads = spreads.map((sp, idx) => {
          if (idx === 0 || sp.template === "quiet_spread" || sp.template === "personal_memory") {
            return { ...sp, duotone: "none" };
          }
          const custom = styleMap.get(sp.id);
          if (!custom) return { ...sp, duotone: "none" };
          return {
            ...sp,
            chapterColor: density === "quiet" ? "paper" : custom.chapterColor,
            duotone: "none",
          };
        });
      }
    } catch (err) {
      // Fallback already populated cleanly.
      usedGemini = false;
      const classified =
        err instanceof GeminiApiError ? err : classifyGeminiError(err);
      if (classified.kind === "auth" || classified.kind === "quota") {
        geminiWarning = classified.message;
      }
    }
  }

  const issuePlan: IssuePlan = {
    id: `issue-${session.sessionId}-${density}`,
    title: story.title,
    subtitle: story.subtitle,
    year: story.year,
    trim,
    density,
    filmStock: "portra_50",
    direction,
    spreads,
  };

  return { issuePlan, usedGemini, geminiWarning };
}
