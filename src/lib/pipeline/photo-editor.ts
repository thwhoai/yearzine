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
  classifyGeminiError,
  GeminiApiError,
  isGeminiConfigured,
  type GeminiInlinePart,
} from "@/lib/gemini";
import { hammingDistanceHex } from "@/lib/ingest";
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
  geminiWarning: string | null;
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

const GEMINI_BATCH_SIZE = 8;
const GEMINI_BATCH_CONCURRENCY = 8;
const GEMINI_SHORTLIST_CAP = 220;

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

function isExactBurstDuplicate(
  photo: PhotoAsset,
  signal: PrepassPhotoSignal | undefined,
  photosById: Map<string, PhotoAsset>,
): boolean {
  if (!signal?.clusterDuplicateOf) return false;
  if (photo.burstGroupId) return true;
  const winner = photosById.get(signal.clusterDuplicateOf);
  if (winner?.perceptualHash && photo.perceptualHash) {
    return hammingDistanceHex(winner.perceptualHash, photo.perceptualHash) <= 8;
  }
  return false;
}

function shouldPrefilterCut(
  photo: PhotoAsset,
  signal: PrepassPhotoSignal | undefined,
  manifestEntry: DemoManifestEntry | undefined,
  photosById: Map<string, PhotoAsset>,
): boolean {
  if (manifestEntry?.role === "cut") return true;
  if (signal?.isLikelyScreenshot) return true;
  if (!manifestEntry && (photo.clarityScore ?? 50) < 14) return true;
  if (!manifestEntry && (photo.meanLuma ?? 128) < 32) return true;
  if (!manifestEntry && isExactBurstDuplicate(photo, signal, photosById)) {
    return true;
  }
  return false;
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
      "Outtake frame";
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

function selectMonthStratifiedShortlist(
  candidates: PhotoAsset[],
  prepass: CurationPrepassResult,
  cap: number,
): PhotoAsset[] {
  const primaryPool = candidates.filter(
    (p) => !prepass.signalsById.get(p.id)?.clusterDuplicateOf,
  );
  const pool = primaryPool.length >= cap ? primaryPool : candidates;
  if (pool.length <= cap) return pool;

  const byBucket = new Map<number, PhotoAsset[]>();
  for (const photo of pool) {
    const bucketKey = photo.monthIndex ?? 0;
    const list = byBucket.get(bucketKey);
    if (list) {
      list.push(photo);
    } else {
      byBucket.set(bucketKey, [photo]);
    }
  }

  for (const list of byBucket.values()) {
    list.sort((a, b) => (b.clarityScore ?? 50) - (a.clarityScore ?? 50));
  }

  const bucketKeys = Array.from(byBucket.keys()).sort((a, b) => a - b);
  const selected: PhotoAsset[] = [];
  const cursors = new Map<number, number>(bucketKeys.map((k) => [k, 0]));

  while (selected.length < cap) {
    let addedInRound = false;
    for (const key of bucketKeys) {
      if (selected.length >= cap) break;
      const list = byBucket.get(key)!;
      const idx = cursors.get(key)!;
      if (idx < list.length) {
        selected.push(list[idx]);
        cursors.set(key, idx + 1);
        addedInRound = true;
      }
    }
    if (!addedInRound) break;
  }

  return selected;
}

function orderForBatching(
  photos: PhotoAsset[],
  prepass: CurationPrepassResult,
): PhotoAsset[] {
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

  const thumbs = await Promise.all(
    batch.map((photo) => readThumbnailBase64(sessionId, photo.id)),
  );

  for (let i = 0; i < batch.length; i++) {
    const photo = batch[i];
    const b64 = thumbs[i];
    const sig = prepass.signalsById.get(photo.id);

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
        text: `BEGIN PHOTO id=${photo.id} (cluster: ${sig?.sceneClusterId ?? "none"})`,
      });
      parts.push({
        inlineData: {
          mimeType: "image/jpeg",
          data: b64,
        },
      });
      parts.push({
        text: `END PHOTO id=${photo.id}`,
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
3. Match every visualSummary ONLY to the image strictly between BEGIN PHOTO id=... and END PHOTO id=... — never mix descriptions across IDs.
4. Write visualSummary as a concrete 6-12 word description naming tangible materials, light, and subject visible in the pixels (e.g. "Glazed stoneware bowl in warm window light on dark oak").
   - BAN vague filler like "Photo of...", "Frame 01", "Plate 01", or "Camera frame".
   - NEVER include timestamps, dates, cities, or invented names/events.
   - Write in natural sentence case (NEVER ALL-CAPS).
5. For cut items: keep=false, role="cut", and provide a concise sentence-case cutReason (e.g. "Tall mobile screenshot", "Near-duplicate museum angle", "Video player UI screenshot", "Printed receipt / document", "Motion-blurred pocket frame", "Underexposed dark frame").
6. Valid themes: "food", "transit", "people", "trips", "quiet_moments", "architecture", "nature".
7. Valid roles: "cover_candidate", "hero", "supporting", "cut".
8. Return ALL required fields on every item: photoId, keep, cutReason (string or null), role, themes (1-3 valid strings), visualSummary (6-12 words), heroScore (number on 0-10 scale, e.g. 8.8 for heroes, 2.0 for cuts).`;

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
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.startsWith("Frame captured in") ||
    trimmed.startsWith("Camera roll frame") ||
    /^(Photo of|Frame \d+|Plate \d+|Camera frame)/i.test(trimmed)
  ) {
    return "";
  }
  return trimmed;
}

/**
 * Agent 1: Multi-layer curation pre-pass + parallel Gemini Flash triage (with deterministic fallback).
 */
export async function runPhotoEditor(
  session: SessionRecord,
  options: { apiKeyOverride?: string; deterministicOnly?: boolean } = {},
): Promise<PhotoEditorOutput> {
  const prepass = await runCurationPrepass(session);
  const manifest = await loadDemoManifest(session.isDemo);
  const photosById = new Map(session.photos.map((p) => [p.id, p]));

  const geminiMap = new Map<string, PhotoTriageItem>();
  let usedGemini = false;
  let geminiWarning: string | null = null;

  if (!options.deterministicOnly && isGeminiConfigured(options.apiKeyOverride)) {
    const candidates = session.photos.filter(
      (p) =>
        !shouldPrefilterCut(
          p,
          prepass.signalsById.get(p.id),
          manifest[p.fileName],
          photosById,
        ),
    );
    const shortlisted =
      candidates.length > GEMINI_SHORTLIST_CAP
        ? selectMonthStratifiedShortlist(
            candidates,
            prepass,
            GEMINI_SHORTLIST_CAP,
          )
        : candidates;
    const ordered = orderForBatching(shortlisted, prepass);
    const batches: PhotoAsset[][] = [];
    for (let i = 0; i < ordered.length; i += GEMINI_BATCH_SIZE) {
      batches.push(ordered.slice(i, i + GEMINI_BATCH_SIZE));
    }

    let abortedOnFatalError = false;
    let cursor = 0;
    const workerCount = Math.min(
      GEMINI_BATCH_CONCURRENCY,
      Math.max(1, batches.length),
    );

    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (cursor < batches.length && !abortedOnFatalError) {
          const batchIdx = cursor++;
          const batch = batches[batchIdx];
          try {
            const items = await runGeminiPhotoBatch(
              session.sessionId,
              batch,
              prepass,
              options.apiKeyOverride,
            );
            for (const rawItem of items) {
              const normalized =
                rawItem.keep && rawItem.heroScore > 0 && rawItem.heroScore <= 1
                  ? {
                      ...rawItem,
                      heroScore: Number((rawItem.heroScore * 10).toFixed(1)),
                    }
                  : rawItem;
              geminiMap.set(normalized.photoId, normalized);
            }
          } catch (err) {
            const classified =
              err instanceof GeminiApiError ? err : classifyGeminiError(err);
            if (classified.kind === "auth" || classified.kind === "quota") {
              geminiWarning = classified.message;
              abortedOnFatalError = true;
            } else if (!geminiWarning) {
              geminiWarning = `Gemini photo curation fell back to local pre-pass (${classified.message}).`;
            }
          }
        }
      }),
    );

    if (abortedOnFatalError) {
      geminiMap.clear();
      usedGemini = false;
    } else if (geminiMap.size > 0) {
      usedGemini = true;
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
          "Outtake frame";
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
        cutReason: keep ? null : cutReason || "Outtake frame",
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
    geminiWarning,
  };
}
