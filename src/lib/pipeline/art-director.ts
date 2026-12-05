import { z } from "zod";

import { callGeminiJson, isGeminiConfigured } from "@/lib/gemini";
import type { PhotoEditorOutput } from "@/lib/pipeline/photo-editor";
import {
  collectUniqueCities,
  computeCollapsedDateRange,
  type StoryPlanDraft,
} from "@/lib/pipeline/story-editor";
import {
  chapterColorSchema,
  directionContractSchema,
  duotonePresetSchema,
  type ChapterColor,
  type DensityPreset,
  type DirectionContract,
  type DuotonePreset,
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
}

const geminiArtDirectionSchema = z.object({
  direction: directionContractSchema,
  spreadStyling: z
    .array(
      z.object({
        spreadId: z.string().min(1),
        chapterColor: chapterColorSchema,
        duotone: duotonePresetSchema,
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
  const duotones = seedBrief.duotoneOrder;
  let colorIdx = 0;
  let duoIdx = 0;

  return spreads.map((sp, idx) => {
    const pageNumberStart = idx * 2 + 1;

    if (idx === 0) {
      return {
        ...sp,
        density,
        chapterColor: "paper",
        duotone: "none",
        pageNumberStart,
      };
    }

    // Preserve calibrated demo spread colors/duotones while varying Spread 5 & 8 by density.
    if (isDemo && spreads.length === 8) {
      return {
        ...sp,
        pageNumberStart,
      };
    }

    if (sp.template === "quiet_spread") {
      return {
        ...sp,
        density: "quiet",
        chapterColor: "paper",
        duotone: "none",
        pageNumberStart,
      };
    }

    if (sp.template === "personal_memory") {
      return {
        ...sp,
        density: density === "loud" ? "editorial" : density,
        chapterColor: "paper",
        duotone: "none",
        pageNumberStart,
      };
    }

    if (sp.template === "duotone_month") {
      const wash: DuotonePreset =
        density === "quiet" ? "olive" : duotones[duoIdx++ % duotones.length];
      return {
        ...sp,
        density: density === "loud" ? "editorial" : density,
        chapterColor: "paper",
        duotone: wash,
        pageNumberStart,
      };
    }

    if (sp.template === "giant_month_opener") {
      const color: ChapterColor =
        density === "quiet"
          ? "paper"
          : palette[colorIdx++ % palette.length];
      return {
        ...sp,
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
  const { keptPhotos, cutPhotos } = editorOutput;
  const cities = collectUniqueCities(keptPhotos);
  const dateRange = computeCollapsedDateRange(keptPhotos);
  const pageCount = story.spreads.length * 2;
  const placeSummary =
    cities.length > 0 ? cities.slice(0, 5).join(", ") : "your camera roll";

  const pacingDescription =
    density === "loud"
      ? "high-chroma chapter stocks, split condensed openers, and brisk visual rhythm"
      : density === "quiet"
        ? "uncoated archival paper, wide negative-space margins, and unhurried pacing"
        : "alternating saturated openers, 70/30 cross-spine spreads, and cobalt/terracotta duotone plates";

  return {
    thesis: `${pageCount} tactile print pages edited from ${session.photos.length} frames (${keptPhotos.length} kept, ${cutPhotos.length} cut) across ${placeSummary}.`,
    ownWorld: `Warm archival paper paired with ${pacingDescription}.`,
    story: session.isDemo
      ? "Moves from summer coastal light and Singapore rain into Kyoto cobalt timber, nine shared meals, quiet water, and a 24-hour transit clock."
      : `Traces ${dateRange} across ${story.spreads.length} spreads — balancing anchor memories, contact indexes, and quiet intervals.`,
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

  if (!options.deterministicOnly && isGeminiConfigured(options.apiKeyOverride)) {
    const spreadBriefs = spreads.map((s) => ({
      id: s.id,
      template: s.template,
      chapterLabel: s.chapterLabel,
      headline: s.headline,
      dateRangeLabel: s.dateRangeLabel,
      photoCount: s.photoIds.length,
    }));

    const systemInstruction = `You are Agent 3 (Art Director) for Yearzine, an independent print photography magazine combining Popeye / Casa Brutus energy with Apartamento paper restraint.
Return JSON matching { "direction": { thesis, ownWorld, story, skeleton, form }, "spreadStyling"?: [{ spreadId, chapterColor, duotone }] }.
Rules:
1. Write all 5 DirectionContract fields in crisp, concrete editorial English (natural sentence case, zero ALL-CAPS spam, zero generic AI hype).
2. Incorporate the mood directive naturally without inventing fake events or exposing internal parameters.
3. For spreadStyling (optional), keep cover_contents and quiet_spread on "paper" with duotone "none"; keep loud openers on saturated stock ("canary", "sky", "rose", "vermilion") with duotone "none"; keep duotone_month on "paper" with "cobalt", "olive", or "terracotta".`;

    try {
      const res = await callGeminiJson({
        tier: "pro",
        systemInstruction,
        parts: [
          {
            text: `Density preset: ${density}\nTrim: ${trim}\nCreative mood: ${seedBrief.leadMood}\nPalette order: ${seedBrief.paletteOrder.join(", ")}\nDuotone order: ${seedBrief.duotoneOrder.join(", ")}\nTotal ingested: ${session.photos.length}, kept: ${editorOutput.keptPhotos.length}, cut: ${editorOutput.cutPhotos.length}\nSpreads:\n${JSON.stringify(spreadBriefs)}`,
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
            return sp;
          }
          const custom = styleMap.get(sp.id);
          if (!custom) return sp;
          return {
            ...sp,
            chapterColor:
              sp.template === "duotone_month"
                ? "paper"
                : density === "quiet"
                  ? "paper"
                  : custom.chapterColor,
            duotone:
              sp.template === "duotone_month"
                ? custom.duotone === "none"
                  ? "cobalt"
                  : custom.duotone
                : "none",
          };
        });
      }
    } catch {
      // Fallback already populated cleanly.
      usedGemini = false;
    }
  }

  const issuePlan: IssuePlan = {
    id: `issue-${session.sessionId}-${density}`,
    title: story.title,
    subtitle: story.subtitle,
    year: story.year,
    trim,
    density,
    direction,
    spreads,
  };

  return { issuePlan, usedGemini };
}
