import { z } from "zod";

import {
  callGeminiJson,
  classifyGeminiError,
  GeminiApiError,
  isGeminiConfigured,
} from "@/lib/gemini";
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
  geminiWarning: string | null;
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
  spreads: z.array(geminiSpreadDraftSchema).min(2).max(24),
});

export function computeCollapsedDateRange(photos: PhotoAsset[]): string {
  const dated = photos.filter((p) => p.capturedAt !== null);
  if (dated.length === 0) return "2026";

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

/**
 * Scales target spread count cleanly across 3..24 spreads (6..48 pages),
 * handling tiny 1..3 photo sets without repeating the cover frame.
 */
export function computeTargetSpreadCount(keptCount: number): number {
  if (keptCount <= 1) return 1;
  if (keptCount <= 3) return 2;
  if (keptCount <= 8) return 3;
  if (keptCount <= 13) return 4;
  if (keptCount <= 18) return 5;
  if (keptCount <= 25) return 6;
  if (keptCount <= 31) return 7;
  if (keptCount <= 40) return 8;
  if (keptCount <= 52) return 9;
  if (keptCount <= 62) return 10;
  if (keptCount <= 70) return 11;
  if (keptCount <= 75) return 12;
  if (keptCount <= 120) {
    return 13 + Math.min(3, Math.floor(((keptCount - 76) / 45) * 4));
  }
  if (keptCount <= 180) {
    return 17 + Math.min(3, Math.floor(((keptCount - 121) / 60) * 4));
  }
  return 21 + Math.min(3, Math.floor(((keptCount - 181) / 100) * 4));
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
      note: "Edited from 36 camera-roll frames into sixteen pages.",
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
      vibeTags: ["Coastal surf", "Golden hour", "Open water"],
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
      vibeTags: ["Machiya dusk", "Bamboo shade", "Night ridge"],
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
      chapterLabel: "November",
      headline: "Valley Water Before Dusk · 08/11/26",
      dateRangeLabel: "Mar–Nov 2026",
      vibeTags: ["Still water", "Morning linen", "Unhurried"],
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
      vibeTags: ["Rail platforms", "Harbor light", "Night alleys"],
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
            ? "Late Autumn"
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
          ? ["Penang", "Taipei", "Late autumn"]
          : density === "quiet"
            ? ["Twilight", "Uncoated paper", "Still light"]
            : ["Penang", "Taipei", "Autumn light"],
      note:
        density === "loud"
          ? "Closing the annual on vermilion stock — Penang shophouses, Taipei hillside lanterns, and twilight ocean swell."
          : density === "quiet"
            ? "An unhurried closing spread on warm archival paper, leaving quiet margin after the final frame."
            : "Warm terracotta plates drawing Penang shophouses and Taipei hillside dusk into one closing cadence.",
      captions: buildPureCaptionsMap(s8Ids, triageById, groundedCaptionIds),
      pageNumberStart: 15,
    },
  ];

  return spreads.filter((sp) => sp.photoIds.length > 0);
}

function getTimeOfDayTitle(photos: PhotoAsset[]): string {
  const hours = photos
    .map((p) => (p.capturedAt ? new Date(p.capturedAt).getUTCHours() : null))
    .filter((h): h is number => h !== null);
  if (hours.length === 0) return "Daylight Notes";
  const avg = hours.reduce((sum, h) => sum + h, 0) / hours.length;
  if (avg < 10) return "Morning Light";
  if (avg < 14) return "Midday Walk";
  if (avg < 18) return "Late Light";
  return "Evening Table";
}

function buildGroundedDynamicTitles(
  template: SpreadPlan["template"],
  wrappedVariant: SpreadPlan["wrappedVariant"] | undefined,
  photos: PhotoAsset[],
  spreadIdx: number,
): { chapterLabel: string; headline: string; vibeTags: string[] } {
  const datedPhoto = photos.find((p) => p.monthIndex !== null);
  const monthName = datedPhoto?.monthIndex
    ? MONTH_NAMES[datedPhoto.monthIndex - 1]
    : null;
  const city = photos.find((p) => p.locationLabel)?.locationLabel ?? null;
  const timeTitle = getTimeOfDayTitle(photos);
  const dateRange = computeCollapsedDateRange(photos);

  const fallbackHeadlines = [
    "Midweek Walk",
    "Late Light",
    "Weekend Frames",
    "Evening Table",
    "Morning Notes",
    "Still Water",
  ];
  const fallbackPick = fallbackHeadlines[spreadIdx % fallbackHeadlines.length];

  if (template === "giant_month_opener") {
    const label = monthName ?? city ?? `Chapter ${spreadIdx}`;
    const headline = city
      ? `${monthName ?? timeTitle} in ${city}`
      : `${monthName ?? "Weekend"} Notes`;
    return {
      chapterLabel: label,
      headline,
      vibeTags: [city, monthName, timeTitle].filter((v): v is string => Boolean(v)).slice(0, 3),
    };
  }

  if (template === "personal_memory") {
    const label = monthName ?? (city ? `Days in ${city}` : timeTitle);
    const headline = city ? `${timeTitle} · ${city}` : `${timeTitle} · ${dateRange}`;
    return {
      chapterLabel: label,
      headline,
      vibeTags: [city, dateRange].filter((v): v is string => Boolean(v)).slice(0, 2),
    };
  }

  if (template === "duotone_month") {
    const label = city ?? monthName ?? "Blue Hour";
    const headline = city
      ? `${city} Streets`
      : monthName
        ? `${monthName} Light`
        : fallbackPick;
    return {
      chapterLabel: label,
      headline,
      vibeTags: [city, monthName].filter((v): v is string => Boolean(v)).slice(0, 2),
    };
  }

  if (template === "wrapped_index") {
    if (wrappedVariant === "transit_timeline") {
      return {
        chapterLabel: "Day Clock",
        headline: city ? `Hours in ${city}` : "Morning to Night",
        vibeTags: [city, dateRange].filter((v): v is string => Boolean(v)).slice(0, 2),
      };
    }
    const label = monthName ?? city ?? "Weekend Frames";
    const headline = city
      ? `${monthName ?? "Frames"} in ${city}`
      : monthName
        ? `${monthName} Contact Sheet`
        : "Weekend Frames";
    return {
      chapterLabel: label,
      headline,
      vibeTags: [city, monthName].filter((v): v is string => Boolean(v)).slice(0, 2),
    };
  }

  // quiet_spread
  const label = monthName ?? city ?? "Still Light";
  const headline = city
    ? `${city} Afternoon`
    : monthName
      ? `${monthName} Afternoon`
      : "Afternoon Light";
  return {
    chapterLabel: label,
    headline,
    vibeTags: [city, timeTitle].filter((v): v is string => Boolean(v)).slice(0, 2),
  };
}

function buildDeterministicDynamicSpreads(
  density: DensityPreset,
  editorOutput: PhotoEditorOutput,
): SpreadPlan[] {
  const { keptPhotos, triageById, prepass } = editorOutput;
  const fullDateRange = computeCollapsedDateRange(keptPhotos);
  const cities = collectUniqueCities(keptPhotos);
  const photosById = new Map(keptPhotos.map((p) => [p.id, p]));
  const coverHero = pickCoverHero(keptPhotos, photosById, triageById, false);
  const targetCount = computeTargetSpreadCount(keptPhotos.length);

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
      note: "",
      captions: {},
      pageNumberStart: 1,
    },
  ];

  if (keptPhotos.length <= 1) {
    return spreads;
  }

  // Never repeat coverHero onto content spreads.
  const orderedPool = keptPhotos.filter((p) => p.id !== coverHero.id);

  if (keptPhotos.length <= 3) {
    const ids = orderedPool.map((p) => p.id);
    const titleInfo = buildGroundedDynamicTitles("personal_memory", undefined, orderedPool, 1);
    spreads.push({
      id: "spread-2",
      template: "personal_memory",
      density: density === "loud" ? "editorial" : density,
      chapterColor: "paper",
      duotone: "none",
      photoIds: ids,
      chapterLabel: titleInfo.chapterLabel,
      headline: titleInfo.headline,
      dateRangeLabel: computeCollapsedDateRange(orderedPool),
      vibeTags: titleInfo.vibeTags,
      note: "",
      captions: {},
      pageNumberStart: 3,
    });
    return spreads;
  }

  const foodPool = orderedPool.filter((p) =>
    triageById.get(p.id)?.themes.includes("food"),
  );
  const hasFoodCatalog = foodPool.length >= 6;
  const { spanMinutes } = getMinuteSpan(orderedPool);
  const hasDayClock = spanMinutes >= 90 && orderedPool.length >= 8;

  const contentSpreadCount = Math.min(
    Math.max(2, targetCount - 1),
    Math.floor(orderedPool.length / 2) || 1,
  );

  // Build rhythmic template cycle supporting 2..23 content spreads (up to 24 total spreads).
  const templatePattern: Array<{
    template: SpreadPlan["template"];
    wrappedVariant?: SpreadPlan["wrappedVariant"];
    preferredSize: number;
  }> = [
    { template: "giant_month_opener", preferredSize: 4 },
    { template: "personal_memory", preferredSize: 2 },
    { template: "duotone_month", preferredSize: 5 },
    { template: "wrapped_index", wrappedVariant: "food_grid", preferredSize: 6 },
    { template: "quiet_spread", preferredSize: 4 },
    {
      template: "wrapped_index",
      wrappedVariant: hasDayClock ? "transit_timeline" : "food_grid",
      preferredSize: 6,
    },
  ];

  // Partition orderedPool sequentially across contentSpreadCount chapters while respecting sceneClusterId uniqueness per spread.
  const usedContentIds = new Set<string>();
  let poolCursor = 0;

  // If >= 6 food photos exist, reserve up to 9 food photos for one Tasties spread.
  const tastiesSlotIndex = hasFoodCatalog
    ? Math.min(3, contentSpreadCount - 1)
    : -1;
  const reservedFoodIds = hasFoodCatalog
    ? new Set(foodPool.slice(0, 9).map((p) => p.id))
    : new Set<string>();

  for (let s = 0; s < contentSpreadCount; s++) {
    const remainingSlots = contentSpreadCount - s;
    const isTastiesSlot = s === tastiesSlotIndex;

    const spec =
      s === contentSpreadCount - 1 && contentSpreadCount >= 7
        ? {
            template: (density === "loud"
              ? "giant_month_opener"
              : density === "quiet"
                ? "quiet_spread"
                : "duotone_month") as SpreadPlan["template"],
            wrappedVariant: undefined,
            preferredSize: 4,
          }
        : templatePattern[s % templatePattern.length];

    if (isTastiesSlot) {
      const foodIds: string[] = [];
      const clusters = new Set<string>();
      for (const fp of foodPool) {
        if (foodIds.length >= 9) break;
        if (usedContentIds.has(fp.id)) continue;
        const cid = prepass.signalsById.get(fp.id)?.sceneClusterId;
        if (cid && clusters.has(cid)) continue;
        usedContentIds.add(fp.id);
        if (cid) clusters.add(cid);
        foodIds.push(fp.id);
      }

      if (foodIds.length >= 4) {
        const chosenPhotos = foodIds
          .map((id) => photosById.get(id))
          .filter((p): p is PhotoAsset => Boolean(p));
        spreads.push({
          id: `spread-${spreads.length + 1}`,
          template: "wrapped_index",
          density: "loud",
          chapterColor: density === "loud" ? "rose" : "paper",
          duotone: "none",
          wrappedVariant: "food_grid",
          photoIds: foodIds,
          chapterLabel: "Tasties",
          headline: `Meals worth keeping · ${inferIssueYear(chosenPhotos)}`,
          dateRangeLabel: computeCollapsedDateRange(chosenPhotos),
          vibeTags: ["Nine plates", "Shared tables"].slice(0, 2),
          note: "",
          captions: {},
          pageNumberStart: spreads.length * 2 + 1,
        });
        continue;
      }
    }

    const availableNonReserved = orderedPool.filter(
      (p) => !usedContentIds.has(p.id) && (s >= tastiesSlotIndex || !reservedFoodIds.has(p.id)),
    );
    const availableAny = orderedPool.filter((p) => !usedContentIds.has(p.id));
    const sourcePool =
      availableNonReserved.length >= remainingSlots ? availableNonReserved : availableAny;
    if (sourcePool.length === 0) break;

    const minReserve = Math.max(0, (remainingSlots - 1) * 2);
    const maxBudget = Math.max(1, sourcePool.length - minReserve);
    const desired =
      s === contentSpreadCount - 1
        ? Math.min(9, sourcePool.length)
        : Math.min(spec.preferredSize, maxBudget);

    const chosenIds: string[] = [];
    const spreadClusters = new Set<string>();
    for (let i = 0; i < sourcePool.length && chosenIds.length < desired; i++) {
      const candidate = sourcePool[i];
      const cid = prepass.signalsById.get(candidate.id)?.sceneClusterId;
      if (cid && spreadClusters.has(cid)) continue;
      usedContentIds.add(candidate.id);
      if (cid) spreadClusters.add(cid);
      chosenIds.push(candidate.id);
      poolCursor += 1;
    }

    if (chosenIds.length === 0) {
      const fallback = availableAny[0];
      if (!fallback) break;
      usedContentIds.add(fallback.id);
      chosenIds.push(fallback.id);
    }

    const chosenPhotos = chosenIds
      .map((id) => photosById.get(id))
      .filter((p): p is PhotoAsset => Boolean(p));

    // Never emit wrapped_index with fewer than 4 frames unless it's the final pool.
    let template = spec.template;
    let wrappedVariant = spec.wrappedVariant;
    if (template === "wrapped_index" && chosenIds.length < 4) {
      template = "duotone_month";
      wrappedVariant = undefined;
    }

    const titleInfo = buildGroundedDynamicTitles(
      template,
      wrappedVariant,
      chosenPhotos,
      s + 1,
    );

    spreads.push({
      id: `spread-${spreads.length + 1}`,
      template,
      density,
      chapterColor: "paper",
      duotone: "none",
      ...(wrappedVariant ? { wrappedVariant } : {}),
      photoIds: chosenIds,
      chapterLabel: titleInfo.chapterLabel,
      headline: titleInfo.headline,
      dateRangeLabel: computeCollapsedDateRange(chosenPhotos),
      vibeTags: titleInfo.vibeTags,
      note: "",
      captions: {},
      pageNumberStart: spreads.length * 2 + 1,
    });
  }

  void poolCursor;
  return spreads;
}

async function tryGeminiStoryDraft(
  session: SessionRecord,
  density: DensityPreset,
  editorOutput: PhotoEditorOutput,
  apiKeyOverride?: string,
): Promise<{ spreads: SpreadPlan[] | null; warning: string | null }> {
  const { keptPhotos, triageById, groundedCaptionIds, prepass } = editorOutput;
  if (!isGeminiConfigured(apiKeyOverride) || keptPhotos.length < 4) {
    return { spreads: null, warning: null };
  }

  const targetCount = computeTargetSpreadCount(keptPhotos.length);
  const foodCount = keptPhotos.filter((p) =>
    triageById.get(p.id)?.themes.includes("food"),
  ).length;
  const { spanMinutes } = getMinuteSpan(keptPhotos);

  // Cap inventory passed to Story Editor at 140 sharp representative frames if 1,000-photo upload.
  const inventoryPool =
    keptPhotos.length > 140
      ? keptPhotos.filter((_, idx) => idx % Math.ceil(keptPhotos.length / 140) === 0)
      : keptPhotos;

  const inventory = inventoryPool.map((p) => ({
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
Plan ${Math.min(targetCount, 14)} spreads (spreads[0] must be template "cover_contents" with 1 cover photoId).
Hard curatorial rules:
1. NEVER reuse any photoId across content spreads (spreads.slice(1)). Every photoId in spreads.slice(1) must be globally unique.
2. NEVER place 2 photos from the same sceneClusterId on the same spread.
3. Only use chapterLabel "Tasties" (wrappedVariant: "food_grid") if >= 6 food photos exist (foodCount=${foodCount}). Otherwise use a grounded month/city/theme title.
4. Only use "Day Clock" (wrappedVariant: "transit_timeline") if capture times span multiple hours (spanMinutes=${spanMinutes}).
5. Collapse dateRangeLabel to a single date (e.g. "23/05/26") when all photos on a spread share the same day.
6. Use warm, factual calendar/time-of-day/location-grounded titles (e.g. "May in Kyoto", "Late Light", "Evening Table"). Ban mechanical jargon ("Cross-Spine", "Monograph", "Contact Index", "Quiet Interval", "Opening Sequence").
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
        chapterLabel = spreadPhotos[0]?.locationLabel ?? "Weekend Frames";
      }
      if (wrappedVariant === "transit_timeline" && spanMinutes < 60) {
        wrappedVariant = "food_grid";
        if (chapterLabel.toLowerCase().includes("day clock")) {
          chapterLabel = spreadPhotos[0]?.locationLabel ?? "Selected Plates";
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
      return { spreads: sanitized, warning: null };
    }
    return { spreads: null, warning: null };
  } catch (err) {
    const classified =
      err instanceof GeminiApiError ? err : classifyGeminiError(err);
    return {
      spreads: null,
      warning:
        classified.kind === "auth" || classified.kind === "quota"
          ? classified.message
          : null,
    };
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
  let geminiWarning: string | null = null;

  if (useDemoLayout) {
    spreads = buildDemoSpreads(density, editorOutput);
  } else {
    const geminiAttempt =
      options.deterministicOnly || editorOutput.geminiWarning
        ? { spreads: null, warning: null }
        : await tryGeminiStoryDraft(
            session,
            density,
            editorOutput,
            options.apiKeyOverride,
          );
    if (geminiAttempt.spreads) {
      spreads = geminiAttempt.spreads;
      usedGemini = true;
    } else {
      geminiWarning = geminiAttempt.warning;
      spreads = buildDeterministicDynamicSpreads(density, editorOutput);
    }
  }

  const heroSelections: HeroSelection[] = spreads.map((sp) => {
    const leadId = sp.photoIds[0] ?? keptPhotos[0].id;
    const summary = triageById.get(leadId)?.visualSummary ?? "Lead frame";
    return {
      spreadId: sp.id,
      photoId: leadId,
      rationale: `${sp.headline ?? sp.chapterLabel ?? "Spread"}: ${summary}`,
    };
  });

  return {
    title: "Yearzine",
    subtitle: `${keptPhotos.length} kept moments · ${fullDateRange}`,
    year,
    spreads,
    heroSelections,
    usedGemini,
    geminiWarning,
  };
}
