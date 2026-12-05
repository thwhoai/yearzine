import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

import {
  runCurationPrepass,
  type CurationPrepassResult,
  type PrepassPhotoSignal,
} from "@/lib/curation-prepass";
import {
  callGeminiJson,
  isGeminiConfigured,
  type GeminiInlinePart,
} from "@/lib/gemini";
import {
  photoTriageItemSchema,
  type PhotoAsset,
  type PhotoTheme,
  type PhotoTriageItem,
  type PhotoTriageRole,
} from "@/lib/schema";
import {
  readThumbnailBase64,
  type SessionRecord,
} from "@/lib/session-store";

export interface DemoManifestEntry {
  city?: string;
  themes?: PhotoTheme[];
  summary?: string;
  role?: PhotoTriageRole;
  cutReason?: string | null;
}

export type DemoManifest = Record<string, DemoManifestEntry>;

export interface PhotoEditorOutput {
  triageItems: PhotoTriageItem[];
  keptPhotos: PhotoAsset[];
  cutPhotos: PhotoAsset[];
  triageById: Map<string, PhotoTriageItem>;
  groundedCaptionIds: Set<string>;
  prepass: CurationPrepassResult;
  usedGemini: boolean;
}

const CUT_REASON_LABELS: Record<string, string> = {
  burst_duplicate: "Near-duplicate burst shot (+3s)",
  receipt_or_document: "Printed receipt / document",
  motion_blur: "Motion-blurred pocket frame",
  underexposed: "Underexposed dark frame",
};

const geminiBatchSchema = z.object({
  items: z.array(photoTriageItemSchema),
});

export async function loadDemoManifest(isDemo: boolean): Promise<DemoManifest> {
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

function inferFallbackThemes(photo: PhotoAsset): PhotoTheme[] {
  const themes: PhotoTheme[] = [];
  if (photo.locationLabel) {
    themes.push("trips");
  }
  if (photo.aspectRatio !== null && photo.aspectRatio >= 1.35) {
    themes.push("nature");
  }
  if (themes.length === 0) {
    themes.push("quiet_moments");
  }
  return themes;
}

function genericVisualLabel(photo: PhotoAsset): string {
  if (photo.aspectRatio !== null && photo.aspectRatio < 0.85) {
    return "Portrait camera frame";
  }
  if (photo.aspectRatio !== null && photo.aspectRatio > 1.35) {
    return "Wide camera frame";
  }
  return "Square camera frame";
}

function buildDeterministicTriageItem(
  photo: PhotoAsset,
  signal: PrepassPhotoSignal | undefined,
  manifestEntry: DemoManifestEntry | undefined,
): { item: PhotoTriageItem; hasGroundedDescription: boolean } {
  const isScreenshot = Boolean(signal?.isLikelyScreenshot);
  const isClusterDup = Boolean(signal?.clusterDuplicateOf);
  const manifestCut = manifestEntry?.role === "cut";
  const lowClarity = !manifestEntry && (photo.clarityScore ?? 50) < 14;
  const underexposed = !manifestEntry && (photo.meanLuma ?? 128) < 32;

  let keep = true;
  let cutReason: string | null = null;

  if (manifestCut) {
    keep = false;
    cutReason =
      (manifestEntry?.cutReason && CUT_REASON_LABELS[manifestEntry.cutReason]) ||
      "Editorial outtake";
  } else if (isScreenshot) {
    keep = false;
    cutReason = "Tall mobile screenshot";
  } else if (isClusterDup && !manifestEntry) {
    keep = false;
    cutReason = photo.burstGroupId
      ? "Near-duplicate burst shot"
      : "Near-duplicate scene angle";
  } else if (isClusterDup && manifestEntry && photo.burstGroupId) {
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
  } else if (manifestEntry?.role && manifestEntry.role !== "cut") {
    role = manifestEntry.role;
    heroScore =
      role === "cover_candidate"
        ? 9.4 + clarityBonus * 0.5
        : role === "hero"
          ? 8.5 + clarityBonus * 0.6
          : 7.1 + clarityBonus * 0.7;
  } else {
    const isPortraitHero = photo.aspectRatio !== null && photo.aspectRatio < 0.85;
    role = isPortraitHero ? "cover_candidate" : "hero";
    heroScore = Number((7.6 + clarityBonus * 1.6).toFixed(1));
  }

  const hasGroundedDescription = Boolean(manifestEntry?.summary);
  const visualSummary = manifestEntry?.summary ?? genericVisualLabel(photo);

  return {
    item: {
      photoId: photo.id,
      keep,
      cutReason,
      role,
      themes:
        manifestEntry?.themes && manifestEntry.themes.length > 0
          ? manifestEntry.themes
          : inferFallbackThemes(photo),
      visualSummary,
      heroScore: Number(Math.min(10, heroScore).toFixed(1)),
    },
    hasGroundedDescription,
  };
}

function orderForBatching(
  photos: PhotoAsset[],
  prepass: CurationPrepassResult,
): PhotoAsset[] {
  // Keep members of the same sceneClusterId adjacent so Gemini inspects angles side-by-side.
  const clustered: PhotoAsset[] = [];
  const singles: PhotoAsset[] = [];
  for (const photo of photos) {
    const sig = prepass.signalsById.get(photo.id);
    if (sig?.sceneClusterId) {
      clustered.push(photo);
    } else {
      singles.push(photo);
    }
  }
  clustered.sort((a, b) => {
    const ca = prepass.signalsById.get(a.id)?.sceneClusterId ?? "";
    const cb = prepass.signalsById.get(b.id)?.sceneClusterId ?? "";
    return ca.localeCompare(cb);
  });
  return [...clustered, ...singles];
}

async function runGeminiPhotoBatch(
  sessionId: string,
  batch: PhotoAsset[],
  prepass: CurationPrepassResult,
  apiKeyOverride?: string,
): Promise<PhotoTriageItem[]> {
  const parts: GeminiInlinePart[] = [];
  const metadataList: Array<Record<string, unknown>> = [];

  for (const photo of batch) {
    const sig = prepass.signalsById.get(photo.id);
    const b64 = await readThumbnailBase64(sessionId, photo.id);
    metadataList.push({
      photoId: photo.id,
      aspectRatio: photo.aspectRatio,
      capturedAt: photo.capturedAt,
      isLikelyScreenshot: sig?.isLikelyScreenshot ?? false,
      sceneClusterId: sig?.sceneClusterId ?? null,
      clusterDuplicateOf: sig?.clusterDuplicateOf ?? null,
      clarityScore: photo.clarityScore ?? null,
      meanLuma: photo.meanLuma ?? null,
    });
    if (b64) {
      parts.push({
        text: `Photo ${photo.id} (cluster: ${sig?.sceneClusterId ?? "none"}, screenshotFlag: ${sig?.isLikelyScreenshot ? "true" : "false"}):`,
      });
      parts.push({
        inlineData: {
          mimeType: "image/jpeg",
          data: b64,
        },
      });
    }
  }

  parts.push({
    text: `Batch metadata JSON:\n${JSON.stringify(metadataList)}`,
  });

  const systemInstruction = `You are Agent 1 (Photo Editor) for Yearzine, an independent print magazine.
Inspect every photo carefully and return JSON matching { "items": PhotoTriageItem[] }.

Hard editorial rules:
1. Hard-cut ALL screenshots (iPhone/Android UI, chat screens, maps, social feeds, video player overlays with timestamps like 05:50), text slides, printed menus, receipts, documents, and severely blurry or dark frames.
2. Keep AT MOST 1 strongest, best-framed shot per sceneClusterId (and also cut any visually near-identical angles of the same subject/exhibit/dish even across clusters).
3. For every item, write visualSummary as a pure 5-10 word pixel-grounded description of what is visible in the frame.
   - NEVER include timestamps, dates, cities, or invented names/events in visualSummary.
   - Write in natural sentence case (NEVER ALL-CAPS).
4. For cut items: keep=false, role="cut", and provide a concise sentence-case cutReason (e.g. "Tall mobile screenshot", "Near-duplicate museum angle", "Video player UI screenshot", "Printed receipt / document", "Motion-blurred pocket frame", "Underexposed dark frame").
5. Valid themes: "food", "transit", "people", "trips", "quiet_moments", "architecture", "nature".
6. Valid roles: "cover_candidate", "hero", "supporting", "cut".`;

  const res = await callGeminiJson({
    tier: "flash",
    systemInstruction,
    parts,
    schema: geminiBatchSchema,
    temperature: 0.25,
    timeoutMs: 40000,
    apiKeyOverride,
  });

  return res.items;
}

function sanitizeSummary(raw: string): string {
  // Strip accidental ALL-CAPS shouting or leftover "Frame captured in" boilerplate.
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.startsWith("Frame captured in") ||
    trimmed.startsWith("Camera roll frame")
  ) {
    return "";
  }
  return trimmed;
}

/**
 * Agent 1: Multi-layer curation pre-pass + Gemini Flash triage (with deterministic fallback).
 */
export async function runPhotoEditor(
  session: SessionRecord,
  options: { apiKeyOverride?: string; deterministicOnly?: boolean } = {},
): Promise<PhotoEditorOutput> {
  const prepass = await runCurationPrepass(session);
  const manifest = await loadDemoManifest(session.isDemo);

  const geminiMap = new Map<string, PhotoTriageItem>();
  let usedGemini = false;

  if (!options.deterministicOnly && isGeminiConfigured(options.apiKeyOverride)) {
    const ordered = orderForBatching(session.photos, prepass);
    const BATCH_SIZE = 16;
    try {
      for (let i = 0; i < ordered.length; i += BATCH_SIZE) {
        const batch = ordered.slice(i, i + BATCH_SIZE);
        const items = await runGeminiPhotoBatch(
          session.sessionId,
          batch,
          prepass,
          options.apiKeyOverride,
        );
        for (const item of items) {
          geminiMap.set(item.photoId, item);
        }
      }
      if (geminiMap.size > 0) {
        usedGemini = true;
      }
    } catch {
      // Gracefully fall back to deterministic prepass curation if Gemini call fails.
      geminiMap.clear();
      usedGemini = false;
    }
  }

  const triageItems: PhotoTriageItem[] = [];
  const triageById = new Map<string, PhotoTriageItem>();
  const groundedCaptionIds = new Set<string>();

  for (const photo of session.photos) {
    const signal = prepass.signalsById.get(photo.id);
    const manifestEntry = manifest[photo.fileName];
    const fromGemini = geminiMap.get(photo.id);

    if (fromGemini) {
      let keep = fromGemini.keep;
      let role = fromGemini.role;
      let cutReason = fromGemini.cutReason;

      if (manifestEntry?.role === "cut") {
        keep = false;
        role = "cut";
        cutReason =
          (manifestEntry.cutReason &&
            CUT_REASON_LABELS[manifestEntry.cutReason]) ||
          "Editorial outtake";
      } else if (signal?.isLikelyScreenshot) {
        keep = false;
        role = "cut";
        cutReason = cutReason || "Tall mobile screenshot";
      }

      const cleanedSummary = sanitizeSummary(fromGemini.visualSummary);
      if (cleanedSummary) {
        groundedCaptionIds.add(photo.id);
      }

      const item: PhotoTriageItem = {
        photoId: photo.id,
        keep,
        cutReason: keep ? null : cutReason || "Editorial outtake",
        role: keep ? (role === "cut" ? "supporting" : role) : "cut",
        themes:
          fromGemini.themes.length > 0
            ? fromGemini.themes
            : inferFallbackThemes(photo),
        visualSummary: cleanedSummary || genericVisualLabel(photo),
        heroScore: keep ? fromGemini.heroScore : Math.min(3, fromGemini.heroScore),
      };

      triageItems.push(item);
      triageById.set(photo.id, item);
    } else {
      const { item, hasGroundedDescription } = buildDeterministicTriageItem(
        photo,
        signal,
        manifestEntry,
      );
      if (hasGroundedDescription) {
        groundedCaptionIds.add(photo.id);
      }
      triageItems.push(item);
      triageById.set(photo.id, item);
    }
  }

  // Hard invariant: keep at most 1 frame per sceneClusterId (keep highest heroScore).
  const clusterKept = new Map<string, PhotoTriageItem>();
  for (const item of triageItems) {
    if (!item.keep) continue;
    const clusterId = prepass.signalsById.get(item.photoId)?.sceneClusterId;
    if (!clusterId) continue;

    const prevWinner = clusterKept.get(clusterId);
    if (!prevWinner) {
      clusterKept.set(clusterId, item);
      continue;
    }

    if (item.heroScore > prevWinner.heroScore) {
      prevWinner.keep = false;
      prevWinner.role = "cut";
      prevWinner.cutReason = "Near-duplicate scene angle";
      clusterKept.set(clusterId, item);
    } else {
      item.keep = false;
      item.role = "cut";
      item.cutReason = "Near-duplicate scene angle";
    }
  }

  const keptPhotos: PhotoAsset[] = [];
  const cutPhotos: PhotoAsset[] = [];
  for (const photo of session.photos) {
    const item = triageById.get(photo.id);
    if (item?.keep) {
      keptPhotos.push(photo);
    } else {
      cutPhotos.push(photo);
    }
  }

  // Never allow 0 kept photos when at least 1 photo was ingested.
  if (keptPhotos.length === 0 && session.photos.length > 0) {
    const nonScreenshot = session.photos.filter(
      (p) => !prepass.signalsById.get(p.id)?.isLikelyScreenshot,
    );
    const pool = nonScreenshot.length > 0 ? nonScreenshot : session.photos;
    const rescued = [...pool].sort(
      (a, b) => (b.clarityScore ?? 50) - (a.clarityScore ?? 50),
    )[0];
    const rescuedItem = triageById.get(rescued.id);
    if (rescuedItem) {
      rescuedItem.keep = true;
      rescuedItem.cutReason = null;
      rescuedItem.role = "hero";
      rescuedItem.heroScore = 7.5;
    }
    keptPhotos.push(rescued);
    const cutIdx = cutPhotos.findIndex((p) => p.id === rescued.id);
    if (cutIdx !== -1) cutPhotos.splice(cutIdx, 1);
  }

  return {
    triageItems,
    keptPhotos,
    cutPhotos,
    triageById,
    groundedCaptionIds,
    prepass,
    usedGemini,
  };
}
