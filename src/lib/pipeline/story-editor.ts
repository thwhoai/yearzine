import { z } from "zod";

import { callGeminiJson, isGeminiConfigured } from "@/lib/gemini";
import type { PhotoEditorOutput } from "@/lib/pipeline/photo-editor";
import {
  spreadTemplateSchema,
  wrappedVariantSchema,
  type DensityPreset,
  type HeroSelection,
  type PhotoAsset,
  type PhotoTriageItem,
  type SpreadPlan,
} from "@/lib/schema";
import type { SessionRecord } from "@/lib/session-store";

export interface StoryPlanDraft {
  title: string;
  subtitle: string;
  year: number;
  spreads: SpreadPlan[];
  heroSelections: HeroSelection[];
  usedGemini: boolean;
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const geminiSpreadDraftSchema = z.object({
  template: spreadTemplateSchema,
  wrappedVariant: wrappedVariantSchema.optional(),
  photoIds: z.array(z.string().min(1)).min(1),
  chapterLabel: z.string().min(1),
  headline: z.string().min(1),
  subheadline: z.string().optional(),
  dateRangeLabel: z.string().optional(),
  vibeTags: z.array(z.string()).max(4).default([]),
  note: z.string().optional(),
});

const geminiStoryResponseSchema = z.object({
  subtitle: z.string().min(1),
  spreads: z.array(geminiSpreadDraftSchema).min(2).max(8),
});

export function computeCollapsedDateRange(photos: PhotoAsset[]): string {
  const dated = photos.filter((p) => p.capturedAt !== null);
  if (dated.length === 0) return "2026 Edition";

  const uniqueDates = Array.from(
    new Set(dated.map((p) => p.dateStamp).filter((d): d is string => Boolean(d))),
  );
  if (uniqueDates.length === 1) {
    return uniqueDates[0];
  }

  const first = dated[0];
  const last = dated[dated.length - 1];
  const firstMonth = first.monthIndex ? SHORT_MONTHS[first.monthIndex - 1] : null;
  const lastMonth = last.monthIndex ? SHORT_MONTHS[last.monthIndex - 1] : null;
  const year = new Date(last.capturedAt!).getUTCFullYear();

  if (firstMonth && lastMonth && firstMonth !== lastMonth) {
    return `${firstMonth}–${lastMonth} ${year}`;
  }
  if (first.dateStamp && last.dateStamp && first.dateStamp !== last.dateStamp) {
    return `${first.dateStamp}–${last.dateStamp}`;
  }
  return first.dateStamp ?? `${year}`;
}

export function inferIssueYear(photos: PhotoAsset[]): number {
  for (let i = photos.length - 1; i >= 0; i--) {
    const iso = photos[i].capturedAt;
    if (iso) {
      const yr = new Date(iso).getUTCFullYear();
      if (yr >= 1900 && yr <= 2100) return yr;
    }
  }
  return 2026;
}

export function collectUniqueCities(photos: PhotoAsset[]): string[] {
  const cities: string[] = [];
  const seen = new Set<string>();
  for (const photo of photos) {
    if (photo.locationLabel && !seen.has(photo.locationLabel)) {
      seen.add(photo.locationLabel);
      cities.push(photo.locationLabel);
    }
  }
  return cities;
}

function getMinuteSpan(photos: PhotoAsset[]): {
  spanMinutes: number;
  minTime: string | null;
  maxTime: string | null;
} {
  const timed = photos
    .filter((p) => p.capturedAt !== null)
    .map((p) => ({
      ms: new Date(p.capturedAt!).getTime(),
      timeStamp: p.timeStamp,
    }))
    .filter((x) => !Number.isNaN(x.ms))
    .sort((a, b) => a.ms - b.ms);

  if (timed.length < 2) {
    return {
      spanMinutes: 0,
      minTime: timed[0]?.timeStamp ?? null,
      maxTime: timed[0]?.timeStamp ?? null,
    };
  }
  const spanMinutes = Math.round(
    (timed[timed.length - 1].ms - timed[0].ms) / 60000,
  );
  return {
    spanMinutes,
    minTime: timed[0].timeStamp,
    maxTime: timed[timed.length - 1].timeStamp,
  };
}

export function buildPureCaptionsMap(
  photoIds: string[],
  triageById: Map<string, PhotoTriageItem>,
  groundedCaptionIds: Set<string>,
): Record<string, string> {
  const captions: Record<string, string> = {};
  for (const id of photoIds) {
    if (!groundedCaptionIds.has(id)) {
      captions[id] = "";
      continue;
    }
    const summary = triageById.get(id)?.visualSummary?.trim() ?? "";
    if (
      summary &&
      !summary.startsWith("Frame captured in") &&
      !summary.startsWith("Camera roll frame")
    ) {
      captions[id] = summary;
    } else {
      captions[id] = "";
    }
  }
  return captions;
}

function pickCoverHero(
  keptPhotos: PhotoAsset[],
  keptById: Map<string, PhotoAsset>,
  triageById: Map<string, PhotoTriageItem>,
  isDemo: boolean,
): PhotoAsset {
  if (isDemo && keptById.has("demo-12")) {
    return keptById.get("demo-12")!;
  }
  const portraits = keptPhotos.filter(
    (p) => p.aspectRatio !== null && p.aspectRatio < 0.9,
  );
  const pool = portraits.length > 0 ? portraits : keptPhotos;
  return [...pool].sort((a, b) => {
    const sa = triageById.get(a.id)?.heroScore ?? 0;
    const sb = triageById.get(b.id)?.heroScore ?? 0;
    return sb - sa;
  })[0];
}

function takeUnused(
  pool: PhotoAsset[],
  usedIds: Set<string>,
  count: number,
  prepass: PhotoEditorOutput["prepass"],
  usedClustersOnSpread: Set<string>,
): string[] {
  const result: string[] = [];
  for (const photo of pool) {
    if (result.length >= count) break;
    if (usedIds.has(photo.id)) continue;
    const clusterId = prepass.signalsById.get(photo.id)?.sceneClusterId;
    if (clusterId && usedClustersOnSpread.has(clusterId)) continue;

    usedIds.add(photo.id);
    if (clusterId) usedClustersOnSpread.add(clusterId);
    result.push(photo.id);
  }
  return result;
}

function computeTargetSpreadCount(keptCount: number): number {
  if (keptCount <= 1) return 2;
  if (keptCount <= 3) return 3;
  if (keptCount <= 7) return 4;
  if (keptCount <= 12) return 5;
  if (keptCount <= 18) return 6;
  if (keptCount <= 24) return 7;
  return 8;
}

function buildDemoSpreads(
  density: DensityPreset,
  editorOutput: PhotoEditorOutput,
): SpreadPlan[] {
  const { keptPhotos, triageById, groundedCaptionIds } = editorOutput;
  const photosById = new Map(keptPhotos.map((p) => [p.id, p]));
  const fullDateRange = computeCollapsedDateRange(keptPhotos);
  const cities = collectUniqueCities(keptPhotos);
  const coverHero = pickCoverHero(keptPhotos, photosById, triageById, true);

  const pickExisting = (ids: string[]) => ids.filter((id) => photosById.has(id));

  const s2Ids = pickExisting(["demo-22", "demo-23", "demo-25", "demo-28"]);
  const s3Ids = pickExisting(["demo-26", "demo-27"]);
  const s4Ids = pickExisting(["demo-15", "demo-16", "demo-17", "demo-18", "demo-33"]);
  const s5Ids = pickExisting([
    "demo-01",
    "demo-03",
    "demo-05",
    "demo-07",
    "demo-09",
    "demo-13",
    "demo-21",
    "demo-30",
    "demo-36",
  ]);
  const s6Ids = pickExisting(["demo-34", "demo-08", "demo-24", "demo-35"]);
  const s7Ids = pickExisting(["demo-14", "demo-29", "demo-02", "demo-11", "demo-12"]);
  const s8Ids = pickExisting(["demo-04", "demo-19", "demo-32"]);

  const spreads: SpreadPlan[] = [
    {
      id: "spread-1",
      template: "cover_contents",
      density,
      chapterColor: "paper",
      duotone: "none",
      photoIds: [coverHero.id],
      chapterLabel: "Contents",
      headline: "Yearzine",
      subheadline: `${keptPhotos.length} kept plates · ${cities.slice(0, 5).join(" · ")}`,
      dateRangeLabel: fullDateRange,
      vibeTags: [],
      note: `Edited from 36 ingested frames into sixteen print pages.`,
      captions: buildPureCaptionsMap([coverHero.id], triageById, groundedCaptionIds),
      pageNumberStart: 1,
    },
    {
      id: "spread-2",
      template: "giant_month_opener",
      density: "loud",
      chapterColor: "canary",
      duotone: "none",
      photoIds: s2Ids,
      chapterLabel: "August",
      headline: "Salt Air & Late Summer",
      dateRangeLabel: "Jul–Aug 2026",
      vibeTags: ["Canary stock", "Snapshot proofs", "Warm light"],
      note: "Long afternoons between Penang and Singapore — bright shoreline surf, open boat wakes, and dusk portraits.",
      captions: buildPureCaptionsMap(s2Ids, triageById, groundedCaptionIds),
      pageNumberStart: 3,
    },
    {
      id: "spread-3",
      template: "personal_memory",
      density: "editorial",
      chapterColor: "paper",
      duotone: "none",
      photoIds: s3Ids,
      chapterLabel: "Chapter 02 · Late summer",
      headline: "Corner Table After Rain · 14/08/26",
      dateRangeLabel: "14/08/26",
      vibeTags: ["Unhurried", "Night steam"],
      note: "The corner windows fogged from the broth inside while the pavement cooled after rain. Hot chili-oil noodles arrived twenty minutes later.",
      captions: buildPureCaptionsMap(s3Ids, triageById, groundedCaptionIds),
      pageNumberStart: 5,
    },
    {
      id: "spread-4",
      template: "duotone_month",
      density: "editorial",
      chapterColor: "paper",
      duotone: "cobalt",
      photoIds: s4Ids,
      chapterLabel: "Kyoto",
      headline: "Timber & Dusk Lanterns",
      dateRangeLabel: "03–06/05/26",
      vibeTags: ["Cobalt duotone", "Two-ink plate", "Camera index"],
      note: "Printed in Prussian cobalt to unify wooden machiya alleys, bamboo shade, ceramic matcha, shrine timber, and alpine night sky.",
      captions: buildPureCaptionsMap(s4Ids, triageById, groundedCaptionIds),
      pageNumberStart: 7,
    },
    {
      id: "spread-5",
      template: "wrapped_index",
      density: "loud",
      chapterColor: density === "loud" ? "rose" : "paper",
      duotone: "none",
      wrappedVariant: "food_grid",
      photoIds: s5Ids,
      chapterLabel: "Tasties",
      headline: "Nine meals worth keeping · 2026",
      dateRangeLabel: "Jan–Aug 2026",
      vibeTags: ["Nine plates", "Shared tables", "Five cities"],
      note: "Morning espresso, flour-dusted sourdough, steaming broth noodles, market tangerines, slate nigiri, and late-night skewers.",
      captions: buildPureCaptionsMap(s5Ids, triageById, groundedCaptionIds),
      pageNumberStart: 9,
    },
    {
      id: "spread-6",
      template: "quiet_spread",
      density: "quiet",
      chapterColor: "paper",
      duotone: "none",
      photoIds: s6Ids,
      chapterLabel: "Quiet interval",
      headline: "Valley Water Before Dusk · 08/11/26",
      dateRangeLabel: "Mar–Nov 2026",
      vibeTags: ["Open paper", "Still water", "Unhurried"],
      note: "Still valley river water reflecting pale sky, paired with linen window light, calm surf, and plaster shelf prints.",
      captions: buildPureCaptionsMap(s6Ids, triageById, groundedCaptionIds),
      pageNumberStart: 11,
    },
    {
      id: "spread-7",
      template: "wrapped_index",
      density: "loud",
      chapterColor: "sky",
      duotone: "none",
      wrappedVariant: "transit_timeline",
      photoIds: s7Ids,
      chapterLabel: "Day Clock",
      headline: "Departures & Crossings · 00:38–23:48",
      dateRangeLabel: "Jan–Sep 2026",
      vibeTags: ["Sky stock", "Three time bands", "Crossings"],
      note: "Sequenced by hour of capture across commuter rail platforms, riverfront blue hour, and rain-lit Tokyo alleys.",
      captions: buildPureCaptionsMap(s7Ids, triageById, groundedCaptionIds),
      pageNumberStart: 13,
    },
    {
      id: "spread-8",
      template:
        density === "loud"
          ? "giant_month_opener"
          : density === "quiet"
            ? "quiet_spread"
            : "duotone_month",
      density,
      chapterColor: density === "loud" ? "vermilion" : "paper",
      duotone: density === "editorial" ? "terracotta" : "none",
      photoIds: s8Ids,
      chapterLabel:
        density === "loud"
          ? "October"
          : density === "quiet"
            ? "Closing interval"
            : "Autumn",
      headline:
        density === "loud"
          ? "Harbor Swell & Painted Shutters"
          : density === "quiet"
            ? "Painted Shutters & Twilight Swell"
            : "Shophouses & Hillside Dusk",
      dateRangeLabel: "Feb–Oct 2026",
      vibeTags:
        density === "loud"
          ? ["Vermilion stock", "Closing plates", "Late autumn"]
          : density === "quiet"
            ? ["Quiet close", "Uncoated paper", "Still light"]
            : ["Terracotta wash", "Archival close", "Three stops"],
      note:
        density === "loud"
          ? "Closing the annual on vermilion stock — Penang shophouses, Taipei hillside lanterns, and twilight ocean swell."
          : density === "quiet"
            ? "An unhurried closing spread on warm archival paper, leaving quiet margin after the final frame."
            : "Printed in warm terracotta duotone to draw Penang and Taipei into one cohesive closing cadence.",
      captions: buildPureCaptionsMap(s8Ids, triageById, groundedCaptionIds),
      pageNumberStart: 15,
    },
  ];

  return spreads.filter((sp) => sp.photoIds.length > 0);
}

function buildDeterministicDynamicSpreads(
  density: DensityPreset,
  editorOutput: PhotoEditorOutput,
): SpreadPlan[] {
  const { keptPhotos, triageById, groundedCaptionIds, prepass } = editorOutput;
  const photosById = new Map(keptPhotos.map((p) => [p.id, p]));
  const fullDateRange = computeCollapsedDateRange(keptPhotos);
  const cities = collectUniqueCities(keptPhotos);
  const coverHero = pickCoverHero(keptPhotos, photosById, triageById, false);
  const targetCount = computeTargetSpreadCount(keptPhotos.length);

  const foodPool = keptPhotos.filter((p) =>
    triageById.get(p.id)?.themes.includes("food"),
  );
  const hasFoodCatalog = foodPool.length >= 6;
  const { spanMinutes } = getMinuteSpan(keptPhotos);
  const hasDayClock = spanMinutes >= 90 && keptPhotos.length >= 8;

  const usedContentIds = new Set<string>();
  const spreads: SpreadPlan[] = [
    {
      id: "spread-1",
      template: "cover_contents",
      density,
      chapterColor: "paper",
      duotone: "none",
      photoIds: [coverHero.id],
      chapterLabel: "Contents",
      headline: "Yearzine",
      subheadline: `${keptPhotos.length} kept plates${cities.length > 0 ? ` · ${cities.slice(0, 4).join(" · ")}` : ""}`,
      dateRangeLabel: fullDateRange,
      vibeTags: [],
      note: `Curated into ${targetCount * 2} print pages.`,
      captions: buildPureCaptionsMap([coverHero.id], triageById, groundedCaptionIds),
      pageNumberStart: 1,
    },
  ];

  // Order remaining pool starting after cover or chronologically while ensuring coverHero can be placed once if needed for tiny sets.
  const orderedPool = [
    ...keptPhotos.filter((p) => p.id !== coverHero.id),
    ...(keptPhotos.length <= 3 ? [coverHero] : []),
  ];

  interface SlotSpec {
    template: SpreadPlan["template"];
    wrappedVariant?: SpreadPlan["wrappedVariant"];
    minCount: number;
    desiredCount: number;
    chapterLabel: string;
    headlinePrefix: string;
    note: string;
    vibeTags: string[];
  }

  const slots: SlotSpec[] = [];
  if (targetCount >= 4) {
    const firstMonth = orderedPool[0]?.monthIndex
      ? MONTH_NAMES[orderedPool[0].monthIndex - 1]
      : "Chapter I";
    slots.push({
      template: "giant_month_opener",
      minCount: 2,
      desiredCount: Math.min(4, Math.max(2, Math.floor(keptPhotos.length / 5))),
      chapterLabel: firstMonth,
      headlinePrefix: "Opening Sequence",
      note: "Flooded opener introducing the lead frames and daylight tone of the archive.",
      vibeTags: ["Chapter opener", "Proof borders"],
    });
  }

  slots.push({
    template: "personal_memory",
    minCount: keptPhotos.length <= 2 ? 1 : 2,
    desiredCount: keptPhotos.length <= 2 ? 1 : 2,
    chapterLabel: "Close study",
    headlinePrefix: "Cross-Spine Study",
    note: "Anchored across the center binding fold with a close inset detail plate.",
    vibeTags: ["Unhurried", "Cross-spine"],
  });

  if (targetCount >= 5) {
    slots.push({
      template: "duotone_month",
      minCount: 3,
      desiredCount: Math.min(5, Math.max(3, Math.floor(keptPhotos.length / 5))),
      chapterLabel: cities[0] ?? "Monograph",
      headlinePrefix: "Cobalt Plates",
      note: "Unified in a single Prussian cobalt ink wash with a tabular camera index.",
      vibeTags: ["Cobalt duotone", "Camera index"],
    });
  }

  if (targetCount >= 6) {
    slots.push({
      template: "wrapped_index",
      wrappedVariant: "food_grid",
      minCount: 3,
      desiredCount: hasFoodCatalog ? Math.min(9, foodPool.length) : Math.min(6, Math.max(3, Math.floor(keptPhotos.length / 4))),
      chapterLabel: hasFoodCatalog ? "Tasties" : "Index",
      headlinePrefix: hasFoodCatalog ? "Meals worth keeping" : "Visual Contact Index",
      note: hasFoodCatalog
        ? "Numbered culinary plates arranged in a crisp square catalog."
        : "Square contact-sheet index pairing numbered plates with tabular timestamps.",
      vibeTags: [hasFoodCatalog ? "Culinary plates" : "Contact grid", "Numbered legend"],
    });
  }

  if (targetCount >= 3) {
    slots.push({
      template: "quiet_spread",
      minCount: keptPhotos.length <= 4 ? 1 : 2,
      desiredCount: Math.min(4, Math.max(2, Math.floor(keptPhotos.length / 6))),
      chapterLabel: "Quiet interval",
      headlinePrefix: "Quiet Interval",
      note: "Uncoated archival paper breathing room above baseline study frames.",
      vibeTags: ["Open paper", "Calm pacing"],
    });
  }

  if (targetCount >= 7) {
    slots.push({
      template: "wrapped_index",
      wrappedVariant: hasDayClock ? "transit_timeline" : "food_grid",
      minCount: 3,
      desiredCount: Math.min(6, Math.max(3, Math.floor(keptPhotos.length / 5))),
      chapterLabel: hasDayClock ? "Day Clock" : "Plates",
      headlinePrefix: hasDayClock ? "Chronological Sequence" : "Selected Plates",
      note: hasDayClock
        ? "Sequenced chronologically across capture windows."
        : "Additional curated plates arranged on uncoated paper.",
      vibeTags: [hasDayClock ? "Chronological" : "Contact sheet", "Curated"],
    });
  }

  if (targetCount >= 8) {
    slots.push({
      template:
        density === "loud"
          ? "giant_month_opener"
          : density === "quiet"
            ? "quiet_spread"
            : "duotone_month",
      minCount: 3,
      desiredCount: 4,
      chapterLabel: density === "loud" ? "Closing" : density === "quiet" ? "Quiet close" : "Archive",
      headlinePrefix: "Closing Chapter",
      note: "Closing cadence bringing the remaining kept frames together.",
      vibeTags: ["Closing plates", "Print finish"],
    });
  }

  let spreadIndex = 2;
  for (let s = 0; s < slots.length; s++) {
    const slot = slots[s];
    const availableCount = orderedPool.filter((p) => !usedContentIds.has(p.id)).length;
    if (availableCount === 0) break;

    const reserveForRest = slots
      .slice(s + 1)
      .reduce((acc, next) => acc + next.minCount, 0);
    const maxTake = Math.max(1, availableCount - reserveForRest);
    const takeCount = Math.min(slot.desiredCount, maxTake);

    const spreadPool =
      slot.chapterLabel === "Tasties"
        ? [...foodPool, ...orderedPool]
        : orderedPool;

    const chosenIds = takeUnused(
      spreadPool,
      usedContentIds,
      takeCount,
      prepass,
      new Set<string>(),
    );
    if (chosenIds.length === 0) continue;

    const chosenPhotos = chosenIds
      .map((id) => photosById.get(id))
      .filter((p): p is PhotoAsset => Boolean(p));
    const dateRange = computeCollapsedDateRange(chosenPhotos);
    const spreadCity = chosenPhotos.find((p) => p.locationLabel)?.locationLabel;
    const headline = spreadCity
      ? `${slot.headlinePrefix} · ${spreadCity}`
      : `${slot.headlinePrefix} · ${dateRange}`;

    spreads.push({
      id: `spread-${spreadIndex}`,
      template: slot.template,
      density,
      chapterColor: "paper",
      duotone: "none",
      ...(slot.wrappedVariant ? { wrappedVariant: slot.wrappedVariant } : {}),
      photoIds: chosenIds,
      chapterLabel: slot.chapterLabel,
      headline,
      dateRangeLabel: dateRange,
      vibeTags: slot.vibeTags.slice(0, 3),
      note: slot.note,
      captions: buildPureCaptionsMap(chosenIds, triageById, groundedCaptionIds),
      pageNumberStart: (spreadIndex - 1) * 2 + 1,
    });
    spreadIndex += 1;
  }

  return spreads;
}

async function tryGeminiStoryDraft(
  session: SessionRecord,
  density: DensityPreset,
  editorOutput: PhotoEditorOutput,
  apiKeyOverride?: string,
): Promise<SpreadPlan[] | null> {
  const { keptPhotos, triageById, groundedCaptionIds, prepass } = editorOutput;
  if (!isGeminiConfigured(apiKeyOverride) || keptPhotos.length < 4) {
    return null;
  }

  const targetCount = computeTargetSpreadCount(keptPhotos.length);
  const foodCount = keptPhotos.filter((p) =>
    triageById.get(p.id)?.themes.includes("food"),
  ).length;
  const { spanMinutes } = getMinuteSpan(keptPhotos);

  const inventory = keptPhotos.map((p) => ({
    id: p.id,
    dateStamp: p.dateStamp,
    timeStamp: p.timeStamp,
    locationLabel: p.locationLabel,
    aspectRatio: p.aspectRatio,
    sceneClusterId: prepass.signalsById.get(p.id)?.sceneClusterId ?? null,
    themes: triageById.get(p.id)?.themes ?? [],
    role: triageById.get(p.id)?.role ?? "supporting",
    visualSummary: triageById.get(p.id)?.visualSummary ?? "",
  }));

  const systemInstruction = `You are Agent 2 (Story Editor) for Yearzine, an independent print photography magazine.
Plan ${targetCount} spreads (spreads[0] must be template "cover_contents" with 1 cover photoId).
Hard curatorial rules:
1. NEVER reuse any photoId across content spreads (spreads.slice(1)). Every photoId in spreads.slice(1) must be globally unique.
2. NEVER place 2 photos from the same sceneClusterId on the same spread.
3. Only use chapterLabel "Tasties" (wrappedVariant: "food_grid") if >= 6 food photos exist (foodCount=${foodCount}). Otherwise use "Index" or a grounded visual theme.
4. Only use "Day Clock" (wrappedVariant: "transit_timeline") if capture times span multiple hours (spanMinutes=${spanMinutes}).
5. Collapse dateRangeLabel to a single date (e.g. "23/05/26") when all photos on a spread share the same day. Never repeat the same date twice.
6. Write all chapterLabel, headline, subheadline, vibeTags, and note in natural Title Case or sentence case (NO ALL-CAPS SPAM).
7. Showcase diverse templates across: "cover_contents", "giant_month_opener", "personal_memory", "duotone_month", "wrapped_index", "quiet_spread".`;

  try {
    const res = await callGeminiJson({
      tier: "pro",
      systemInstruction,
      parts: [
        {
          text: `Target density: ${density}\nTotal kept photos: ${keptPhotos.length}\nPhoto inventory:\n${JSON.stringify(inventory)}`,
        },
      ],
      schema: geminiStoryResponseSchema,
      temperature: 0.35,
      timeoutMs: 35000,
      apiKeyOverride,
    });

    const photosById = new Map(keptPhotos.map((p) => [p.id, p]));
    const usedContentIds = new Set<string>();
    const sanitized: SpreadPlan[] = [];

    for (let i = 0; i < res.spreads.length; i++) {
      const draft = res.spreads[i];
      const isCover = i === 0;
      const spreadClusters = new Set<string>();
      const validIds: string[] = [];

      for (const pid of draft.photoIds) {
        if (!photosById.has(pid)) continue;
        if (!isCover && usedContentIds.has(pid)) continue;
        const clusterId = prepass.signalsById.get(pid)?.sceneClusterId;
        if (!isCover && clusterId && spreadClusters.has(clusterId)) continue;
        if (!isCover) usedContentIds.add(pid);
        if (clusterId) spreadClusters.add(clusterId);
        validIds.push(pid);
      }

      if (validIds.length === 0) continue;
      const spreadPhotos = validIds
        .map((id) => photosById.get(id))
        .filter((p): p is PhotoAsset => Boolean(p));

      let chapterLabel = draft.chapterLabel;
      let wrappedVariant = draft.wrappedVariant;
      if (chapterLabel.toLowerCase() === "tasties" && foodCount < 6) {
        chapterLabel = "Index";
      }
      if (wrappedVariant === "transit_timeline" && spanMinutes < 60) {
        wrappedVariant = "food_grid";
        if (chapterLabel.toLowerCase().includes("day clock")) {
          chapterLabel = "Index";
        }
      }

      sanitized.push({
        id: `spread-${sanitized.length + 1}`,
        template: isCover ? "cover_contents" : draft.template,
        density,
        chapterColor: "paper",
        duotone: "none",
        ...(draft.template === "wrapped_index"
          ? { wrappedVariant: wrappedVariant ?? "food_grid" }
          : {}),
        photoIds: isCover ? [validIds[0]] : validIds,
        chapterLabel: isCover ? "Contents" : chapterLabel,
        headline: isCover ? "Yearzine" : draft.headline,
        subheadline: draft.subheadline,
        dateRangeLabel: computeCollapsedDateRange(spreadPhotos),
        vibeTags: draft.vibeTags.slice(0, 3),
        note: draft.note,
        captions: buildPureCaptionsMap(
          isCover ? [validIds[0]] : validIds,
          triageById,
          groundedCaptionIds,
        ),
        pageNumberStart: sanitized.length * 2 + 1,
      });
    }

    if (sanitized.length >= 2) {
      return sanitized;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Agent 2: Story Editor — builds chronological, non-repeating spreads with pure captions.
 */
export async function runStoryEditor(
  session: SessionRecord,
  density: DensityPreset,
  editorOutput: PhotoEditorOutput,
  options: { apiKeyOverride?: string; deterministicOnly?: boolean } = {},
): Promise<StoryPlanDraft> {
  const { keptPhotos, triageById } = editorOutput;
  const fullDateRange = computeCollapsedDateRange(keptPhotos);
  const year = inferIssueYear(keptPhotos);
  const useDemoLayout = session.isDemo && keptPhotos.length >= 24;

  let spreads: SpreadPlan[];
  let usedGemini = false;

  if (useDemoLayout) {
    spreads = buildDemoSpreads(density, editorOutput);
  } else {
    const geminiSpreads = options.deterministicOnly
      ? null
      : await tryGeminiStoryDraft(
          session,
          density,
          editorOutput,
          options.apiKeyOverride,
        );
    if (geminiSpreads) {
      spreads = geminiSpreads;
      usedGemini = true;
    } else {
      spreads = buildDeterministicDynamicSpreads(density, editorOutput);
    }
  }

  const heroSelections: HeroSelection[] = spreads.map((sp) => {
    const leadId = sp.photoIds[0] ?? keptPhotos[0].id;
    const summary = triageById.get(leadId)?.visualSummary ?? "Lead frame";
    return {
      spreadId: sp.id,
      photoId: leadId,
      rationale: `${sp.chapterLabel ?? sp.template}: ${summary}`,
    };
  });

  return {
    title: "Yearzine",
    subtitle: `${keptPhotos.length} kept moments · ${fullDateRange}`,
    year,
    spreads,
    heroSelections,
    usedGemini,
  };
}
