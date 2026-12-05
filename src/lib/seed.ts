import crypto from "node:crypto";
import type { ChapterColor, DensityPreset, DuotonePreset } from "./schema";

/**
 * Private Discover Seed Engine.
 *
 * Generates a 64-character random alphanumeric string in memory and inspects
 * its character clusters and numeric intervals to vary editorial layout
 * rhythm, chapter color sequencing, and duotone washes across runs.
 *
 * IMPORTANT: The raw seed string is strictly private creative inspiration and
 * MUST NEVER be returned, logged, rendered in the UI, or embedded in the PDF.
 */

export interface CreativeSeedDirectives {
  paletteOrder: ChapterColor[];
  duotoneOrder: DuotonePreset[];
  chapterCadence: DensityPreset[];
  openerWordStyle: "month_uppercase" | "place_uppercase";
  asymmetricBias: "62_38" | "58_42";
  leadMood: string;
}

const SEED_CHARS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

const SATURATED_COLORS: ChapterColor[] = [
  "canary",
  "sky",
  "navy",
  "rose",
  "vermilion",
];

const DUOTONES: DuotonePreset[] = ["cobalt", "olive", "terracotta"];

function rotateList<T>(items: T[], offset: number): T[] {
  const len = items.length;
  const shift = ((offset % len) + len) % len;
  return [...items.slice(shift), ...items.slice(0, shift)];
}

export function deriveCreativeBriefFromHiddenSeed(
  density: DensityPreset,
): CreativeSeedDirectives {
  const bytes = crypto.randomBytes(64);
  const rawSeed = Array.from(bytes, (b) => SEED_CHARS[b % SEED_CHARS.length]).join(
    "",
  );

  // Inspect clusters & numeric intervals without ever exposing rawSeed.
  let digitSum = 0;
  let upperCount = 0;
  let intervalSum = 0;

  for (let i = 0; i < rawSeed.length; i++) {
    const code = rawSeed.charCodeAt(i);
    if (code >= 48 && code <= 57) digitSum += code - 48;
    if (code >= 65 && code <= 90) upperCount += 1;
    if (i > 0) intervalSum += Math.abs(code - rawSeed.charCodeAt(i - 1));
  }

  const paletteOrder = rotateList(SATURATED_COLORS, digitSum + intervalSum);
  const duotoneOrder = rotateList(DUOTONES, upperCount);

  const chapterCadence: DensityPreset[] =
    density === "loud"
      ? ["loud", "loud", "editorial", "loud", "quiet", "loud"]
      : density === "quiet"
        ? ["editorial", "quiet", "quiet", "editorial", "quiet", "quiet"]
        : ["loud", "editorial", "editorial", "loud", "quiet", "editorial"];

  const openerWordStyle =
    upperCount % 2 === 0 ? "month_uppercase" : "place_uppercase";
  const asymmetricBias = intervalSum % 2 === 0 ? "62_38" : "58_42";

  const moods = [
    "crisp sun-washed print annual with tight tabular captions",
    "unhurried observational notebook anchored by bold condensed type",
    "tactile indie zine pacing with sharp monochrome-to-color contrast",
  ];
  const leadMood = moods[(digitSum + upperCount) % moods.length];

  return {
    paletteOrder,
    duotoneOrder,
    chapterCadence,
    openerWordStyle,
    asymmetricBias,
    leadMood,
  };
}
