import type { IssuePlan, PhotoAsset, SpreadPlan } from "@/lib/schema";

export interface SpreadUpdatePatch {
  headline?: string;
  subheadline?: string;
  note?: string;
  chapterLabel?: string;
  captionUpdate?: { photoId: string; caption: string };
}

export function updateSpread(
  spread: SpreadPlan,
  { captionUpdate, ...fields }: SpreadUpdatePatch,
): SpreadPlan {
  return {
    ...spread,
    ...Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)),
    captions: captionUpdate
      ? { ...spread.captions, [captionUpdate.photoId]: captionUpdate.caption }
      : spread.captions,
  };
}

export interface SpreadTemplateProps {
  issue: IssuePlan;
  spread: SpreadPlan;
  photosById: Record<string, PhotoAsset>;
  editable?: boolean;
  onUpdateSpread?: (spreadId: string, patch: SpreadUpdatePatch) => void;
}

/**
 * Strips auto-generated EXIF date/time/city prefixes and boilerplate fallback
 * strings so captions never repeat timestamps or locations already shown.
 */
export function cleanCaptionText(
  raw: string | undefined,
  photo?: PhotoAsset,
): string {
  if (!raw) return "";
  let text = raw.replace(/\s+/g, " ").trim();
  if (!text) return "";

  text = text
    .replace(
      /^\d{2}\/\d{2}\/\d{2}(?:\s*[·•]\s*\d{2}:\d{2})?(?:\s*[·•]\s*[^—–]+?)?\s*(?:[—–]|\s-\s)\s*/,
      "",
    )
    .trim();

  if (!text) return "";
  if (/^frame captured in\b/i.test(text)) return "";
  if (/^camera roll frame\b/i.test(text)) return "";

  if (/^\d{2}\/\d{2}\/\d{2}(?:\s*[·•–—-]\s*\d{2}:\d{2})?$/.test(text)) {
    return "";
  }
  if (/^\d{2}:\d{2}$/.test(text)) {
    return "";
  }

  if (photo) {
    const candidates = [
      photo.dateStamp,
      photo.timeStamp,
      photo.locationLabel,
      [photo.dateStamp, photo.timeStamp].filter(Boolean).join(" · "),
      [photo.dateStamp, photo.locationLabel].filter(Boolean).join(" · "),
      [photo.timeStamp, photo.locationLabel].filter(Boolean).join(" · "),
      [photo.dateStamp, photo.timeStamp, photo.locationLabel]
        .filter(Boolean)
        .join(" · "),
    ]
      .filter((c): c is string => Boolean(c))
      .map((c) => c.toLowerCase());

    if (candidates.includes(text.toLowerCase())) {
      return "";
    }
  }

  return text;
}

/**
 * Collapses identical date endpoints (e.g. "23/05/26 · 23/05/26" or
 * "23/05/26–23/05/26") and duplicate dot-separated segments.
 */
export function dedupeDateRange(label: string | undefined): string {
  if (!label) return "";
  let cleaned = label.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";

  cleaned = cleaned.replace(
    /\b(\d{2}\/\d{2}\/\d{2})\s*[·•–—-]\s*\1\b/g,
    "$1",
  );

  const parts = cleaned
    .split(/\s*·\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  const unique: string[] = [];
  for (const part of parts) {
    if (!unique.some((u) => u.toLowerCase() === part.toLowerCase())) {
      unique.push(part);
    }
  }
  return unique.join(" · ");
}
