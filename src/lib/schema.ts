import { z } from "zod";

/**
 * Core domain schemas for Yearzine.
 *
 * These are the strict runtime contracts every pipeline stage validates
 * against: photo ingestion (PhotoAsset), the Gemini art-direction pass
 * (DirectionContract), and the final issue assembly (IssuePlan).
 */

/** GPS coordinates normalized to signed decimal degrees. */
export const geoPointSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

/** A single ingested camera-roll photo with normalized EXIF metadata. */
export const photoAssetSchema = z.object({
  id: z.string().min(1),
  fileName: z.string().min(1),
  mimeType: z.string().min(1),
  /** ISO 8601 capture timestamp, or null when the file has no usable EXIF date. */
  capturedAt: z.iso.datetime().nullable(),
  gps: geoPointSchema.nullable(),
  /** Pixel dimensions before EXIF orientation is applied. */
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
  /** EXIF orientation tag (1-8), or null when absent. */
  orientation: z.number().int().min(1).max(8).nullable(),
});

/** Named spread layouts the planner can choose from. */
export const spreadTemplateSchema = z.enum([
  "cover_contents",
  "giant_month_opener",
  "personal_memory",
  "duotone_month",
  "wrapped_index",
  "quiet_spread",
]);

/** Overall visual density / volume of a spread or issue. */
export const densityPresetSchema = z.enum(["loud", "editorial", "quiet"]);

/** Physical trim size of the exported print PDF. */
export const printTrimSchema = z.enum(["a4", "us_magazine"]);

/**
 * The art-direction contract produced by the flagship Gemini pass.
 * Every downstream layout and caption decision must trace back to it.
 */
export const directionContractSchema = z.object({
  /** One-sentence editorial thesis for the whole issue. */
  thesis: z.string().min(1),
  /** The subject's own world: places, people, textures the issue must honor. */
  ownWorld: z.string().min(1),
  /** The narrative arc across the year. */
  story: z.string().min(1),
  /** Structural skeleton: how the arc maps onto sections and spreads. */
  skeleton: z.string().min(1),
  /** Formal language: typography, color, image treatment, pacing. */
  form: z.string().min(1),
});

/** A single planned spread inside an issue. */
export const spreadPlanSchema = z.object({
  id: z.string().min(1),
  template: spreadTemplateSchema,
  density: densityPresetSchema,
  /** References into the issue's PhotoAsset list. */
  photoIds: z.array(z.string().min(1)),
  headline: z.string().optional(),
  note: z.string().optional(),
});

/** The full print-ready issue plan. */
export const issuePlanSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  year: z.number().int().min(1900).max(2100),
  trim: printTrimSchema,
  density: densityPresetSchema,
  direction: directionContractSchema,
  spreads: z.array(spreadPlanSchema).min(1),
});

export type GeoPoint = z.infer<typeof geoPointSchema>;
export type PhotoAsset = z.infer<typeof photoAssetSchema>;
export type SpreadTemplate = z.infer<typeof spreadTemplateSchema>;
export type DensityPreset = z.infer<typeof densityPresetSchema>;
export type PrintTrim = z.infer<typeof printTrimSchema>;
export type DirectionContract = z.infer<typeof directionContractSchema>;
export type SpreadPlan = z.infer<typeof spreadPlanSchema>;
export type IssuePlan = z.infer<typeof issuePlanSchema>;
