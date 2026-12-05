import fs from "node:fs/promises";
import path from "node:path";

import {
  issueBundleSchema,
  type ChapterColor,
  type DensityPreset,
  type DirectionContract,
  type HeroSelection,
  type IssueBundle,
  type PhotoAsset,
  type PhotoTheme,
  type PhotoTriageItem,
  type PhotoTriageRole,
  type PrintTrim,
  type SpreadPlan,
} from "@/lib/schema";
import { deriveCreativeBriefFromHiddenSeed } from "@/lib/seed";
import { saveSessionRecord, type SessionRecord } from "@/lib/session-store";

interface DemoManifestEntry {
  city?: string;
  themes?: PhotoTheme[];
  summary?: string;
  role?: PhotoTriageRole;
  cutReason?: string | null;
}

type DemoManifest = Record<string, DemoManifestEntry>;

export interface BuildBaselineOptions {
  density?: DensityPreset;
  trim?: PrintTrim;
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

const CUT_REASON_LABELS: Record<string, string> = {
  burst_duplicate: "Near-duplicate burst shot (+3s)",
  receipt_or_document: "Printed receipt / document",
  motion_blur: "Motion-blurred pocket frame",
  underexposed: "Underexposed dark frame",
};

async function loadDemoManifest(isDemo: boolean): Promise<DemoManifest> {
  if (!isDemo) return {};
  try {
    const manifestPath = path.join(
      process.cwd(),
      "public",
      "demo-photos",
      "manifest.json",
    );
    const raw = await fs.readFile(manifestPath, "utf-8");
    return JSON.parse(raw) as DemoManifest;
  } catch {
    return {};
  }
}

function formatFallbackSummary(photo: PhotoAsset): string {
  const parts: string[] = [];
  if (photo.locationLabel) {
    parts.push(photo.locationLabel);
  }
  if (photo.dateStamp) {
    parts.push(photo.dateStamp);
  }
  if (photo.timeStamp) {
    parts.push(photo.timeStamp);
  }
  if (parts.length > 0) {
    return `Frame captured in ${parts.join(" · ")}`;
  }
  const cleanName = path.parse(photo.fileName).name.replace(/[-_]+/g, " ");
  return `Camera roll frame (${cleanName})`;
}

function inferFallbackThemes(photo: PhotoAsset): PhotoTheme[] {
  const themes: PhotoTheme[] = [];
  if (photo.locationLabel) {
    themes.push("trips");
  }
  if (photo.aspectRatio && photo.aspectRatio >= 1.35) {
    themes.push("nature");
  }
  if (themes.length === 0) {
    themes.push("quiet_moments");
  }
  return themes;
}

function triageSessionPhotos(
  photos: PhotoAsset[],
  manifest: DemoManifest,
): {
  triageItems: PhotoTriageItem[];
  keptPhotos: PhotoAsset[];
  cutPhotos: PhotoAsset[];
  triageById: Map<string, PhotoTriageItem>;
} {
  const seenBurstGroups = new Set<string>();
  const triageItems: PhotoTriageItem[] = [];
  const keptPhotos: PhotoAsset[] = [];
  const cutPhotos: PhotoAsset[] = [];
  const triageById = new Map<string, PhotoTriageItem>();

  for (const photo of photos) {
    const entry = manifest[photo.fileName];
    const isBurstRepeat = Boolean(
      photo.burstGroupId && seenBurstGroups.has(photo.burstGroupId),
    );
    if (photo.burstGroupId) {
      seenBurstGroups.add(photo.burstGroupId);
    }

    const lowClarity = !entry && (photo.clarityScore ?? 50) < 14;
    const underexposed = !entry && (photo.meanLuma ?? 128) < 38;
    const manifestCut = entry?.role === "cut";

    let keep = true;
    let cutReason: string | null = null;

    if (manifestCut) {
      keep = false;
      cutReason =
        (entry.cutReason && CUT_REASON_LABELS[entry.cutReason]) ||
        "Editorial outtake";
    } else if (isBurstRepeat) {
      keep = false;
      cutReason = "Near-duplicate burst shot (+3s)";
    } else if (lowClarity) {
      keep = false;
      cutReason = "Motion-blurred pocket frame";
    } else if (underexposed) {
      keep = false;
      cutReason = "Underexposed dark frame";
    }

    const clarityBonus = Math.min(1, Math.max(0, (photo.clarityScore ?? 50) / 100));
    let role: PhotoTriageRole;
    let heroScore: number;

    if (!keep) {
      role = "cut";
      heroScore = 2.0;
    } else if (entry?.role && entry.role !== "cut") {
      role = entry.role;
      heroScore =
        role === "cover_candidate"
          ? 9.4 + clarityBonus * 0.5
          : role === "hero"
            ? 8.5 + clarityBonus * 0.6
            : 7.1 + clarityBonus * 0.7;
    } else {
      const isPortraitHero =
        photo.aspectRatio !== null && photo.aspectRatio < 0.85;
      role = isPortraitHero ? "cover_candidate" : "hero";
      heroScore = Number((7.6 + clarityBonus * 1.6).toFixed(1));
    }

    const item: PhotoTriageItem = {
      photoId: photo.id,
      keep,
      cutReason,
      role,
      themes:
        entry?.themes && entry.themes.length > 0
          ? entry.themes
          : inferFallbackThemes(photo),
      visualSummary: entry?.summary ?? formatFallbackSummary(photo),
      heroScore: Number(Math.min(10, heroScore).toFixed(1)),
    };

    triageItems.push(item);
    triageById.set(photo.id, item);

    if (keep) {
      keptPhotos.push(photo);
    } else {
      cutPhotos.push(photo);
    }
  }

  // Never leave keptPhotos empty if at least 1 photo was ingested.
  if (keptPhotos.length === 0 && photos.length > 0) {
    const rescued = [...photos].sort(
      (a, b) => (b.clarityScore ?? 50) - (a.clarityScore ?? 50),
    )[0];
    keptPhotos.push(rescued);
    const idx = triageItems.findIndex((item) => item.photoId === rescued.id);
    if (idx !== -1) {
      triageItems[idx] = {
        ...triageItems[idx],
        keep: true,
        cutReason: null,
        role: "hero",
        heroScore: 7.5,
      };
      triageById.set(rescued.id, triageItems[idx]);
    }
  }

  return { triageItems, keptPhotos, cutPhotos, triageById };
}

function buildCaption(
  photo: PhotoAsset,
  triageById: Map<string, PhotoTriageItem>,
): string {
  const summary = triageById.get(photo.id)?.visualSummary ?? formatFallbackSummary(photo);
  const metaParts: string[] = [];
  if (photo.dateStamp) metaParts.push(photo.dateStamp);
  if (photo.timeStamp) metaParts.push(photo.timeStamp);
  if (photo.locationLabel) metaParts.push(photo.locationLabel);

  if (metaParts.length === 0) {
    return summary;
  }
  return `${metaParts.join(" · ")} — ${summary}`;
}

function buildCaptionsMap(
  photoIds: string[],
  photosById: Map<string, PhotoAsset>,
  triageById: Map<string, PhotoTriageItem>,
): Record<string, string> {
  const captions: Record<string, string> = {};
  for (const id of photoIds) {
    const photo = photosById.get(id);
    if (photo) {
      captions[id] = buildCaption(photo, triageById);
    }
  }
  return captions;
}

function selectDemoOrFallbackIds(
  preferredDemoIds: string[],
  keptPhotos: PhotoAsset[],
  keptById: Map<string, PhotoAsset>,
  desiredCount: number,
  cursorOffset: number,
): string[] {
  const matchedDemo = preferredDemoIds.filter((id) => keptById.has(id));
  if (matchedDemo.length >= Math.min(desiredCount, preferredDemoIds.length)) {
    return matchedDemo.slice(0, desiredCount);
  }

  const picked: string[] = [];
  const seen = new Set<string>();
  for (const id of matchedDemo) {
    if (!seen.has(id)) {
      seen.add(id);
      picked.push(id);
    }
  }

  const maxTarget = Math.min(desiredCount, keptPhotos.length);
  for (let i = 0; i < keptPhotos.length && picked.length < maxTarget; i++) {
    const candidate = keptPhotos[(cursorOffset + i) % keptPhotos.length];
    if (!seen.has(candidate.id)) {
      seen.add(candidate.id);
      picked.push(candidate.id);
    }
  }
  return picked;
}

function computeDateRangeLabel(photos: PhotoAsset[]): string {
  const dated = photos.filter((p) => p.capturedAt !== null);
  if (dated.length === 0) return "2026 Edition";

  const first = dated[0];
  const last = dated[dated.length - 1];
  const firstMonth = first.monthIndex
    ? SHORT_MONTHS[first.monthIndex - 1]
    : null;
  const lastMonth = last.monthIndex
    ? SHORT_MONTHS[last.monthIndex - 1]
    : null;
  const year = new Date(last.capturedAt!).getUTCFullYear();

  if (firstMonth && lastMonth && firstMonth !== lastMonth) {
    return `${firstMonth}–${lastMonth} ${year}`;
  }
  if (first.dateStamp && last.dateStamp && first.dateStamp !== last.dateStamp) {
    return `${first.dateStamp}–${last.dateStamp}`;
  }
  return first.dateStamp ?? `${year}`;
}

function inferYear(photos: PhotoAsset[]): number {
  for (let i = photos.length - 1; i >= 0; i--) {
    const iso = photos[i].capturedAt;
    if (iso) {
      const yr = new Date(iso).getUTCFullYear();
      if (yr >= 1900 && yr <= 2100) return yr;
    }
  }
  return 2026;
}

function uniqueCities(photos: PhotoAsset[]): string[] {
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
    const scoreA = triageById.get(a.id)?.heroScore ?? 0;
    const scoreB = triageById.get(b.id)?.heroScore ?? 0;
    return scoreB - scoreA;
  })[0];
}

function buildClosingSpread(
  density: DensityPreset,
  closingIds: string[],
  photosById: Map<string, PhotoAsset>,
  triageById: Map<string, PhotoTriageItem>,
  isDemo: boolean,
): SpreadPlan {
  const captions = buildCaptionsMap(closingIds, photosById, triageById);
  const closingPhotos = closingIds
    .map((id) => photosById.get(id))
    .filter((p): p is PhotoAsset => Boolean(p));
  const dateRange = isDemo
    ? "Feb–Nov 2026"
    : computeDateRangeLabel(closingPhotos);
  const lastMonthIdx = closingPhotos[closingPhotos.length - 1]?.monthIndex;
  const fallbackMonth = lastMonthIdx
    ? MONTH_NAMES[lastMonthIdx - 1]
    : "October";

  if (density === "loud") {
    return {
      id: "spread-8",
      template: "giant_month_opener",
      density: "loud",
      chapterColor: "vermilion",
      duotone: "none",
      photoIds: closingIds,
      chapterLabel: isDemo ? "October" : fallbackMonth,
      headline: isDemo
        ? "Lantern Hills & Market Crates · 2026"
        : `Closing Chapter · ${dateRange}`,
      dateRangeLabel: dateRange,
      vibeTags: isDemo
        ? ["Vermilion stock", "Closing plates", "Late autumn"]
        : ["Vermilion stock", "Closing plates", "Full color"],
      note: isDemo
        ? "Closing the annual on bold vermilion stock — painted shophouses, hillside lanterns, shared iced coffee, and morning produce."
        : "Closing the issue on vermilion paper stock with the final frames of the sequence.",
      captions,
      pageNumberStart: 15,
    };
  }

  if (density === "quiet") {
    return {
      id: "spread-8",
      template: "quiet_spread",
      density: "quiet",
      chapterColor: "paper",
      duotone: "none",
      photoIds: closingIds,
      chapterLabel: "Closing interval",
      headline: isDemo
        ? "Painted Shutters & Shared Tables · 2026"
        : `Closing Interval · ${dateRange}`,
      dateRangeLabel: dateRange,
      vibeTags: ["Quiet close", "Uncoated paper", "Still light"],
      note: isDemo
        ? "An unhurried closing spread on warm archival paper — leaving quiet margin after the final frame."
        : "An unhurried closing spread on warm archival paper, leaving quiet margin after the last frame.",
      captions,
      pageNumberStart: 15,
    };
  }

  return {
    id: "spread-8",
    template: "duotone_month",
    density: "editorial",
    chapterColor: "paper",
    duotone: "terracotta",
    photoIds: closingIds,
    chapterLabel: isDemo ? "Autumn" : fallbackMonth,
    headline: isDemo
      ? "Painted Shutters & Hillside Dusk · 2026"
      : `Closing Plates · ${dateRange}`,
    dateRangeLabel: dateRange,
    vibeTags: isDemo
      ? ["Terracotta wash", "Archival close", "Four stops"]
      : ["Terracotta wash", "Archival close", "Editorial"],
    note: isDemo
      ? "Printed in warm terracotta duotone to draw Penang, Taipei, and Singapore into one quiet closing cadence."
      : "Printed in warm terracotta duotone to draw the closing plates into one cohesive cadence.",
    captions,
    pageNumberStart: 15,
  };
}

export async function buildBaselineIssueBundle(
  session: SessionRecord,
  options: BuildBaselineOptions = {},
): Promise<IssueBundle> {
  const density: DensityPreset = options.density ?? "editorial";
  const trim: PrintTrim = options.trim ?? "a4";

  if (session.photos.length === 0) {
    throw new Error("Cannot build an issue bundle from an empty photo session.");
  }

  // Derive private creative directives from the hidden 64-char seed (never exposed).
  const seedBrief = deriveCreativeBriefFromHiddenSeed(density);
  const manifest = await loadDemoManifest(session.isDemo);

  const { triageItems, keptPhotos, cutPhotos, triageById } =
    triageSessionPhotos(session.photos, manifest);

  const photosById = new Map(session.photos.map((p) => [p.id, p]));
  const keptById = new Map(keptPhotos.map((p) => [p.id, p]));
  const useDemoIds = session.isDemo && keptPhotos.length >= 24;

  const year = inferYear(keptPhotos);
  const cities = uniqueCities(keptPhotos);
  const fullDateRange = computeDateRangeLabel(keptPhotos);

  const coverHero = pickCoverHero(keptPhotos, keptById, triageById, useDemoIds);

  // Spread 1: Cover + Contents
  const spread1Ids = [coverHero.id];
  const spread1: SpreadPlan = {
    id: "spread-1",
    template: "cover_contents",
    density,
    chapterColor: "paper",
    duotone: "none",
    photoIds: spread1Ids,
    chapterLabel: "Contents",
    headline: "Yearzine",
    subheadline: `${keptPhotos.length} kept plates · ${cities.length > 0 ? cities.slice(0, 5).join(" · ") : "Camera roll edition"}`,
    dateRangeLabel: fullDateRange,
    vibeTags: [],
    note: `Edited from ${session.photos.length} ingested frames into sixteen print pages.`,
    captions: buildCaptionsMap(spread1Ids, photosById, triageById),
    pageNumberStart: 1,
  };

  // Spread 2: Giant Month Opener (Canary Loud)
  const spread2Ids = selectDemoOrFallbackIds(
    ["demo-22", "demo-23", "demo-26", "demo-28"],
    keptPhotos,
    keptById,
    4,
    0,
  );
  const spread2Photos = spread2Ids
    .map((id) => photosById.get(id))
    .filter((p): p is PhotoAsset => Boolean(p));
  const spread2MonthIdx = spread2Photos[0]?.monthIndex;
  const spread2: SpreadPlan = {
    id: "spread-2",
    template: "giant_month_opener",
    density: "loud",
    chapterColor: "canary",
    duotone: "none",
    photoIds: spread2Ids,
    chapterLabel: useDemoIds
      ? "August"
      : spread2MonthIdx
        ? MONTH_NAMES[spread2MonthIdx - 1]
        : "Summer",
    headline: useDemoIds
      ? "Salt Air & Late Summer · Jul–Aug 2026"
      : `First Chapter · ${computeDateRangeLabel(spread2Photos)}`,
    dateRangeLabel: useDemoIds
      ? "Jul–Aug 2026"
      : computeDateRangeLabel(spread2Photos),
    vibeTags: ["Canary stock", "Snapshot proofs", "Warm light"],
    note: useDemoIds
      ? "Long afternoons between Penang and Singapore — bright shoreline surf, golden-hour portraits, and warm corner glass."
      : "Opening chapter flooded in canary stock with proof-bordered frames and chronological plate notes.",
    captions: buildCaptionsMap(spread2Ids, photosById, triageById),
    pageNumberStart: 3,
  };

  // Spread 3: Personal Memory (70/30 Cross-Spine)
  const spread3Ids = selectDemoOrFallbackIds(
    ["demo-26", "demo-27"],
    keptPhotos,
    keptById,
    2,
    Math.min(4, Math.max(0, keptPhotos.length - 2)),
  );
  const spread3Photos = spread3Ids
    .map((id) => photosById.get(id))
    .filter((p): p is PhotoAsset => Boolean(p));
  const spread3City = spread3Photos[0]?.locationLabel;
  const spread3Date = spread3Photos[0]?.dateStamp;
  const spread3: SpreadPlan = {
    id: "spread-3",
    template: "personal_memory",
    density: "editorial",
    chapterColor: "paper",
    duotone: "none",
    photoIds: spread3Ids,
    chapterLabel: useDemoIds ? "Chapter 02 · Late summer" : "Chapter 02 · Memory",
    headline: useDemoIds
      ? "Corner Table After Rain · 14/08/26"
      : `Close Memory${spread3City ? ` · ${spread3City}` : ""}${spread3Date ? ` · ${spread3Date}` : ""}`,
    dateRangeLabel: useDemoIds
      ? "14/08/26 · Singapore"
      : computeDateRangeLabel(spread3Photos),
    vibeTags: useDemoIds
      ? ["Unhurried", "Night steam", "Singapore"]
      : ["Unhurried", "Cross-spine", spread3City ?? "Archival"],
    note: useDemoIds
      ? "The corner windows fogged from the broth inside while the pavement cooled after rain. Hot chili-oil noodles arrived twenty minutes later."
      : "A single wide anchor bled across the center binding fold, paired with a small inset detail plate.",
    captions: buildCaptionsMap(spread3Ids, photosById, triageById),
    pageNumberStart: 5,
  };

  // Spread 4: Duotone Month (Cobalt)
  const spread4Ids = selectDemoOrFallbackIds(
    ["demo-15", "demo-16", "demo-17", "demo-18", "demo-33"],
    keptPhotos,
    keptById,
    5,
    Math.min(6, Math.max(0, keptPhotos.length - 5)),
  );
  const spread4Photos = spread4Ids
    .map((id) => photosById.get(id))
    .filter((p): p is PhotoAsset => Boolean(p));
  const spread4City = spread4Photos[0]?.locationLabel ?? "Monograph";
  const spread4: SpreadPlan = {
    id: "spread-4",
    template: "duotone_month",
    density: "editorial",
    chapterColor: "paper",
    duotone: "cobalt",
    photoIds: spread4Ids,
    chapterLabel: useDemoIds ? "Kyoto" : spread4City,
    headline: useDemoIds
      ? "Timber & Dusk Lanterns · 03/05/26"
      : `Cobalt Study · ${computeDateRangeLabel(spread4Photos)}`,
    dateRangeLabel: useDemoIds
      ? "03–06/05/26 · Kyoto"
      : computeDateRangeLabel(spread4Photos),
    vibeTags: ["Cobalt duotone", "Two-ink plate", "EXIF index"],
    note: useDemoIds
      ? "Printed in Prussian cobalt to unify wooden machiya alleys, tall bamboo shade, ceramic matcha, shrine timber, and alpine night sky."
      : "Unified under a single Prussian cobalt wash with an architectural EXIF specification table.",
    captions: buildCaptionsMap(spread4Ids, photosById, triageById),
    pageNumberStart: 7,
  };

  // Spread 5: Wrapped Index (Food Grid / Tasties)
  const spread5Ids = selectDemoOrFallbackIds(
    [
      "demo-01",
      "demo-03",
      "demo-05",
      "demo-07",
      "demo-09",
      "demo-13",
      "demo-17",
      "demo-21",
      "demo-27",
    ],
    keptPhotos,
    keptById,
    9,
    Math.min(11, Math.max(0, keptPhotos.length - 9)),
  );
  const spread5Color: ChapterColor = density === "loud" ? "rose" : "paper";
  const spread5: SpreadPlan = {
    id: "spread-5",
    template: "wrapped_index",
    density: "loud",
    chapterColor: spread5Color,
    duotone: "none",
    wrappedVariant: "food_grid",
    photoIds: spread5Ids,
    chapterLabel: useDemoIds ? "Tasties" : "Contact Sheet",
    headline: useDemoIds
      ? "Nine meals worth keeping · 2026"
      : `Nine frames worth keeping · ${year}`,
    dateRangeLabel: useDemoIds ? "Jan–Aug 2026" : fullDateRange,
    vibeTags: useDemoIds
      ? ["Nine plates", "Shared tables", "Five cities"]
      : ["Contact grid", "Numbered legend", "Archival"],
    note: useDemoIds
      ? "Morning espresso, flour-dusted sourdough, steaming broth noodles, market tangerines, slate nigiri, and late-night skewers."
      : "Numbered square contact sheet pairing crisp corner tags with a two-column tabular legend.",
    captions: buildCaptionsMap(spread5Ids, photosById, triageById),
    pageNumberStart: 9,
  };

  // Spread 6: Quiet Spread (68%+ Negative Space)
  const spread6Ids = selectDemoOrFallbackIds(
    ["demo-34", "demo-08", "demo-24", "demo-35"],
    keptPhotos,
    keptById,
    4,
    Math.min(20, Math.max(0, keptPhotos.length - 4)),
  );
  const spread6Photos = spread6Ids
    .map((id) => photosById.get(id))
    .filter((p): p is PhotoAsset => Boolean(p));
  const spread6: SpreadPlan = {
    id: "spread-6",
    template: "quiet_spread",
    density: "quiet",
    chapterColor: "paper",
    duotone: "none",
    photoIds: spread6Ids,
    chapterLabel: "Quiet interval",
    headline: useDemoIds
      ? "Valley Water Before Dusk · 08/11/26"
      : `Quiet Interval · ${computeDateRangeLabel(spread6Photos)}`,
    dateRangeLabel: useDemoIds
      ? "Mar–Nov 2026"
      : computeDateRangeLabel(spread6Photos),
    vibeTags: ["Open paper", "Still water", "Unhurried"],
    note: useDemoIds
      ? "Still valley river water reflecting pale sky, paired with linen window light, calm surf, and plaster shelf prints."
      : "Generous uncoated paper breathing space above small baseline study frames.",
    captions: buildCaptionsMap(spread6Ids, photosById, triageById),
    pageNumberStart: 11,
  };

  // Spread 7: Wrapped Index (Day Clock Transit Timeline)
  const spread7Ids = selectDemoOrFallbackIds(
    [
      "demo-14",
      "demo-29",
      "demo-24",
      "demo-25",
      "demo-22",
      "demo-02",
      "demo-32",
      "demo-11",
      "demo-12",
    ],
    keptPhotos,
    keptById,
    9,
    Math.min(24, Math.max(0, keptPhotos.length - 9)),
  );
  const spread7: SpreadPlan = {
    id: "spread-7",
    template: "wrapped_index",
    density: "loud",
    chapterColor: "sky",
    duotone: "none",
    wrappedVariant: "transit_timeline",
    photoIds: spread7Ids,
    chapterLabel: "Day Clock",
    headline: useDemoIds
      ? "Departures & Crossings · 07:48–21:18"
      : `Day Clock · ${fullDateRange}`,
    dateRangeLabel: useDemoIds ? "Morning to Night · 2026" : fullDateRange,
    vibeTags: ["Sky stock", "Three time bands", "Crossings"],
    note: useDemoIds
      ? "Sequenced by hour of capture across morning rail platforms, afternoon coastal crossings, and blue-hour city walks."
      : "Sequenced into morning, afternoon, and evening bands by capture timestamp.",
    captions: buildCaptionsMap(spread7Ids, photosById, triageById),
    pageNumberStart: 13,
  };

  // Spread 8: Closing spread driven by DensityPreset
  const spread8Ids = selectDemoOrFallbackIds(
    ["demo-04", "demo-19", "demo-30", "demo-36"],
    keptPhotos,
    keptById,
    4,
    Math.max(0, keptPhotos.length - 4),
  );
  const spread8 = buildClosingSpread(
    density,
    spread8Ids,
    photosById,
    triageById,
    useDemoIds,
  );

  const spreads: SpreadPlan[] = [
    spread1,
    spread2,
    spread3,
    spread4,
    spread5,
    spread6,
    spread7,
    spread8,
  ];

  const heroSelections: HeroSelection[] = spreads.map((sp) => {
    const leadId = sp.photoIds[0] ?? coverHero.id;
    const summary = triageById.get(leadId)?.visualSummary ?? "Selected anchor frame";
    return {
      spreadId: sp.id,
      photoId: leadId,
      rationale: `${sp.chapterLabel ?? sp.template}: ${summary}`,
    };
  });

  const cityListText =
    cities.length > 0 ? cities.slice(0, 5).join(", ") : "your camera roll";

  const direction: DirectionContract = {
    thesis: `Sixteen tactile print pages edited from ${session.photos.length} frames (${keptPhotos.length} kept, ${cutPhotos.length} cut) across ${cityListText}.`,
    ownWorld:
      "Warm uncoated archival paper paired with flooded Canary, Sky, and Vermilion chapter stock plus Risograph duotone washes.",
    story: useDemoIds
      ? "Moves from summer coastal light and Singapore rain into Kyoto cobalt timber, nine shared meals, quiet water, and a 24-hour transit clock."
      : `Traces ${fullDateRange} through chronological chapters, close cross-spine memories, and quiet breathing intervals.`,
    skeleton:
      "Eight alternating spreads: cover and contents, flooded opener, 70/30 cross-spine memory, duotone plates, catalog grids, and quiet space.",
    form: `Condensed display numerals, Newsreader roman headings, and tabular mono captions — ${seedBrief.leadMood}.`,
  };

  const bundle: IssueBundle = issueBundleSchema.parse({
    sessionId: session.sessionId,
    photos: session.photos,
    issuePlan: {
      id: `issue-${session.sessionId}-${density}`,
      title: "Yearzine",
      subtitle: `${keptPhotos.length} kept moments · ${fullDateRange}`,
      year,
      trim,
      density,
      direction,
      spreads,
    },
    decisions: {
      totalIngested: session.photos.length,
      totalKept: keptPhotos.length,
      totalCut: cutPhotos.length,
      triageItems,
      heroSelections,
      critic: {
        iterated: false,
        targetSpreadId: spread3.id,
        scoreBefore: 9.2,
        scoreAfter: 9.2,
        beforeScreenshotUrl: null,
        afterScreenshotUrl: null,
        findings: [],
        appliedFixes: [],
      },
      pipelineMode: "deterministic_fallback",
    },
  });

  await saveSessionRecord({
    ...session,
    bundle,
  });

  return bundle;
}
