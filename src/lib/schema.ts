import { z } from "zod";

/**
 * Core domain schemas for Yearzine.
 *
 * Strict runtime contracts shared across EXIF ingestion, perceptual
 * deduplication, the 4 Gemini specialist agents, magazine pagination,
 * and 300-DPI headless Chromium PDF export.
 */

/** GPS coordinates normalized to signed decimal degrees. */
export const geoPointSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

/** A single ingested camera-roll photo with normalized EXIF + perceptual signals. */
export const photoAssetSchema = z.object({
  id: z.string().min(1),
  fileName: z.string().min(1),
  mimeType: z.string().min(1),
  /** Original-resolution URL served to the viewer and 300-DPI PDF renderer. */
  url: z.string().min(1),
  /** 512px thumbnail URL used by Gemini triage and filmstrip previews. */
  thumbUrl: z.string().min(1),
  /** ISO 8601 capture timestamp, or null when the file has no usable EXIF date. */
  capturedAt: z.iso.datetime().nullable(),
  /** Formatted DD/MM/YY print stamp derived deterministically from capturedAt. */
  dateStamp: z.string().nullable(),
  /** Formatted HH:mm 24-hour print stamp derived deterministically from capturedAt. */
  timeStamp: z.string().nullable(),
  /** 1-based month index (1..12) when capturedAt is present. */
  monthIndex: z.number().int().min(1).max(12).nullable(),
  gps: geoPointSchema.nullable(),
  /** Offline-resolved city name or formatted cardinal coordinates, never hallucinated. */
  locationLabel: z.string().nullable(),
  /** Post-orientation pixel width. */
  width: z.number().int().positive().nullable(),
  /** Post-orientation pixel height. */
  height: z.number().int().positive().nullable(),
  /** width / height after EXIF orientation, or null when unknown. */
  aspectRatio: z.number().positive().nullable(),
  /** EXIF orientation tag (1-8), or null when absent. */
  orientation: z.number().int().min(1).max(8).nullable(),
  /** 16-hex-char 64-bit horizontal gradient dHash for burst dedupe. */
  perceptualHash: z.string().nullable(),
  /** Shared burst group ID when captured within 20s and visually near-identical. */
  burstGroupId: z.string().nullable(),
  /** Deterministic sharpness / exposure heuristic (0..100). */
  clarityScore: z.number().min(0).max(100).optional(),
  /** Deterministic mean luma (0..255). */
  meanLuma: z.number().min(0).max(255).optional(),
  /** True when EXIF or Picker metadata identifies an Apple iPhone frame. */
  isIphone: z.boolean().default(false),
});

export const photoThemeSchema = z.enum([
  "food",
  "transit",
  "people",
  "trips",
  "quiet_moments",
  "architecture",
  "nature",
]);

export const photoTriageRoleSchema = z.enum([
  "cover_candidate",
  "hero",
  "supporting",
  "cut",
]);

export const photoTriageItemSchema = z.object({
  photoId: z.string().min(1),
  keep: z.boolean(),
  cutReason: z.string().nullable(),
  role: photoTriageRoleSchema,
  themes: z.array(photoThemeSchema),
  visualSummary: z.string().min(1),
  heroScore: z.number().min(0).max(10),
});

/** Six structurally distinct spread templates. */
export const spreadTemplateSchema = z.enum([
  "cover_contents",
  "giant_month_opener",
  "personal_memory",
  "duotone_month",
  "wrapped_index",
  "quiet_spread",
]);

/** Saturated editorial background colors + warm archival paper. */
export const chapterColorSchema = z.enum([
  "paper",
  "canary",
  "sky",
  "navy",
  "rose",
  "vermilion",
]);

/** Deterministic SVG feColorMatrix duotone washes. */
export const duotonePresetSchema = z.enum([
  "none",
  "cobalt",
  "olive",
  "terracotta",
]);

/** Overall visual density / pacing of a spread or issue. */
export const densityPresetSchema = z.enum(["loud", "editorial", "quiet"]);

/** Physical trim size of the exported print PDF. */
export const printTrimSchema = z.enum(["a5", "a4", "us_magazine"]);

export function formatPrintTrim(trim: PrintTrim): string {
  if (trim === "a5") return "A5";
  if (trim === "us_magazine") return "US Mag";
  return "A4";
}

/** Optional 50% Kodak Portra 400 grade applied to iPhone color frames. */
export const filmStockSchema = z.enum(["portra_50", "off"]);

export const wrappedVariantSchema = z.enum([
  "food_grid",
  "transit_timeline",
  "people_credits",
]);

/** 5-part Art Direction Contract produced by the Art Director agent. */
export const directionContractSchema = z.object({
  thesis: z.string().min(1),
  ownWorld: z.string().min(1),
  story: z.string().min(1),
  skeleton: z.string().min(1),
  form: z.string().min(1),
});

/** A single planned 2-page spread inside an issue. */
export const spreadPlanSchema = z.object({
  id: z.string().min(1),
  template: spreadTemplateSchema,
  density: densityPresetSchema,
  chapterColor: chapterColorSchema.default("paper"),
  duotone: duotonePresetSchema.default("none"),
  wrappedVariant: wrappedVariantSchema.optional(),
  photoIds: z.array(z.string().min(1)),
  chapterLabel: z.string().optional(),
  headline: z.string().optional(),
  subheadline: z.string().optional(),
  dateRangeLabel: z.string().optional(),
  vibeTags: z.array(z.string()).max(4).default([]),
  note: z.string().optional(),
  /** Map from photoId -> grounded inline-editable caption. */
  captions: z.record(z.string(), z.string()).default({}),
  /** Map from photoId -> CSS object-position focal point (e.g. "50% 28%"). */
  focalPoints: z.record(z.string(), z.string()).default({}),
  pageNumberStart: z.number().int().positive().optional(),
});

export const heroSelectionSchema = z.object({
  spreadId: z.string().min(1),
  photoId: z.string().min(1),
  rationale: z.string().min(1),
});

/** Before/after visual proof from the Fresh-Context Design Critic agent. */
export const criticProofSchema = z.object({
  iterated: z.boolean(),
  targetSpreadId: z.string().min(1),
  scoreBefore: z.number().min(0).max(10),
  scoreAfter: z.number().min(0).max(10),
  beforeScreenshotUrl: z.string().nullable(),
  afterScreenshotUrl: z.string().nullable(),
  findings: z.array(z.string()),
  appliedFixes: z.array(z.string()),
});

export const editorialDecisionsSchema = z.object({
  totalIngested: z.number().int().nonnegative(),
  totalKept: z.number().int().nonnegative(),
  totalCut: z.number().int().nonnegative(),
  triageItems: z.array(photoTriageItemSchema),
  heroSelections: z.array(heroSelectionSchema),
  critic: criticProofSchema,
  pipelineMode: z.enum(["gemini", "deterministic_fallback"]),
  geminiWarning: z.string().nullable().optional(),
});

/** The full print-ready issue plan. */
export const issuePlanSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  subtitle: z.string().optional(),
  year: z.number().int().min(1900).max(2100),
  trim: printTrimSchema,
  density: densityPresetSchema,
  filmStock: filmStockSchema.default("portra_50"),
  direction: directionContractSchema,
  spreads: z.array(spreadPlanSchema).min(1),
});

export const issueBundleSchema = z.object({
  sessionId: z.string().min(1),
  photos: z.array(photoAssetSchema),
  issuePlan: issuePlanSchema,
  decisions: editorialDecisionsSchema,
});

export type GeoPoint = z.infer<typeof geoPointSchema>;
export type PhotoAsset = z.infer<typeof photoAssetSchema>;
export type PhotoTheme = z.infer<typeof photoThemeSchema>;
export type PhotoTriageRole = z.infer<typeof photoTriageRoleSchema>;
export type PhotoTriageItem = z.infer<typeof photoTriageItemSchema>;
export type SpreadTemplate = z.infer<typeof spreadTemplateSchema>;
export type ChapterColor = z.infer<typeof chapterColorSchema>;
export type DuotonePreset = z.infer<typeof duotonePresetSchema>;
export type DensityPreset = z.infer<typeof densityPresetSchema>;
export type PrintTrim = z.infer<typeof printTrimSchema>;
export type FilmStock = z.infer<typeof filmStockSchema>;
export type WrappedVariant = z.infer<typeof wrappedVariantSchema>;
export type DirectionContract = z.infer<typeof directionContractSchema>;
export type SpreadPlan = z.infer<typeof spreadPlanSchema>;
export type HeroSelection = z.infer<typeof heroSelectionSchema>;
export type CriticProof = z.infer<typeof criticProofSchema>;
export type EditorialDecisions = z.infer<typeof editorialDecisionsSchema>;
export type IssuePlan = z.infer<typeof issuePlanSchema>;
export type IssueBundle = z.infer<typeof issueBundleSchema>;

export type PipelineStage =
  | "curating"
  | "stories"
  | "art_direction"
  | "critic"
  | "complete";

export type PipelineStreamEvent =
  | {
      type: "stage";
      stage: Exclude<PipelineStage, "complete">;
      status: "started" | "done";
      summary: string;
    }
  | {
      type: "complete";
      bundle: IssueBundle;
    }
  | {
      type: "error";
      message: string;
    };
