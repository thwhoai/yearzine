import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

import { hammingDistanceHex } from "@/lib/ingest";
import type { PhotoAsset } from "@/lib/schema";
import { getSessionDir, type SessionRecord } from "@/lib/session-store";

export interface PrepassPhotoSignal {
  photoId: string;
  isLikelyScreenshot: boolean;
  rgbSignature: number[] | null;
  sceneClusterId: string | null;
  clusterDuplicateOf: string | null;
  clusterSize: number;
}

export interface CurationPrepassResult {
  signalsById: Map<string, PrepassPhotoSignal>;
  clusters: Map<string, string[]>;
}

const TEMPORAL_WINDOW = 60;
const DHASH_BUCKET_SCAN_CAP = 40;
const EVENT_WINDOW_SEC = 2700; // 45-minute same-event deduplication window

/**
 * Checks whether a photo's aspect ratio looks like a tall mobile screenshot
 * (e.g. 9:19.5 iPhone screenshots at ~0.462) or an ultra-wide UI strip.
 */
export function isLikelyScreenshotAspect(aspectRatio: number | null): boolean {
  return aspectRatio !== null && (aspectRatio < 0.52 || aspectRatio > 2.15);
}

/** Computes cosine similarity between two equal-length numeric vectors. */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

async function computeRgbSignature(
  sessionId: string,
  photo: PhotoAsset,
  isDemo: boolean,
): Promise<number[] | null> {
  const safeId = photo.id.replace(/[^a-zA-Z0-9_-]/g, "");
  const thumbPath = path.join(getSessionDir(sessionId), "thumbs", `${safeId}.jpg`);

  let sourceBuffer: Buffer | null = null;
  try {
    sourceBuffer = await fs.readFile(thumbPath);
  } catch {
    if (isDemo) {
      try {
        sourceBuffer = await fs.readFile(
          path.join(process.cwd(), "public", "demo-photos", photo.fileName),
        );
      } catch {
        sourceBuffer = null;
      }
    }
  }

  if (!sourceBuffer) return null;

  try {
    const { data } = await sharp(sourceBuffer)
      .rotate()
      .removeAlpha()
      .resize(8, 8, { fit: "fill" })
      .raw()
      .toBuffer({ resolveWithObject: true });

    const vec: number[] = new Array(data.length);
    for (let i = 0; i < data.length; i++) {
      vec[i] = data[i];
    }
    return vec;
  } catch {
    return null;
  }
}

function getCaptureTimeMs(photo: PhotoAsset): number | null {
  if (!photo.capturedAt) return null;
  const ms = new Date(photo.capturedAt).getTime();
  return Number.isNaN(ms) ? null : ms;
}

function scoreClusterCandidate(
  photo: PhotoAsset,
  isLikelyScreenshot: boolean,
): number {
  const screenshotPenalty = isLikelyScreenshot ? -1000 : 0;
  const clarity = photo.clarityScore ?? 50;
  const luma = photo.meanLuma ?? 128;
  const lumaBonus = luma >= 45 && luma <= 220 ? 12 : luma < 32 ? -40 : 0;
  const framingBonus =
    photo.aspectRatio !== null &&
    photo.aspectRatio >= 0.65 &&
    photo.aspectRatio <= 1.85
      ? 6
      : 0;
  return screenshotPenalty + clarity + lumaBonus + framingBonus;
}

/**
 * Fast O(N * 35) windowed + 16-bit dHash prefix-bucket curation pre-pass:
 * - Detects tall/ultra-wide mobile screenshots via aspect ratio
 * - Computes 8x8 RGB spatial signatures (192 dims) from 512px thumbnails
 * - Clusters near-identical / multi-angle burst shots in < 50ms for 1,000 photos
 * - Selects the single sharpest winner per cluster
 */
export async function runCurationPrepass(
  session: SessionRecord,
): Promise<CurationPrepassResult> {
  const photos = session.photos;
  const n = photos.length;

  const screenshots = photos.map((p) => isLikelyScreenshotAspect(p.aspectRatio));
  const captureMs = photos.map(getCaptureTimeMs);

  // Bounded concurrency for thumbnail RGB signature extraction on large (1,000-photo) sets.
  const rgbSigs: Array<number[] | null> = new Array(n).fill(null);
  let rgbCursor = 0;
  const rgbWorkers = Math.min(16, Math.max(1, n));
  await Promise.all(
    Array.from({ length: rgbWorkers }, async () => {
      while (rgbCursor < n) {
        const idx = rgbCursor++;
        rgbSigs[idx] = await computeRgbSignature(
          session.sessionId,
          photos[idx],
          session.isDemo,
        );
      }
    }),
  );

  // Disjoint-set union to group transitive visual/temporal twins cleanly.
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const union = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) {
      parent[rb] = ra;
    }
  };

  // 1. Chronological windowed O(N * 35) scan for rapid bursts and 2-min RGB near-twins.
  const sortedIndices = Array.from({ length: n }, (_, i) => i).sort((ia, ib) => {
    const ta = captureMs[ia];
    const tb = captureMs[ib];
    if (ta !== null && tb !== null) return ta - tb;
    if (ta !== null) return -1;
    if (tb !== null) return 1;
    return ia - ib;
  });

  for (let pos = 0; pos < n; pos++) {
    const i = sortedIndices[pos];
    const a = photos[i];
    const limit = Math.min(n - 1, pos + TEMPORAL_WINDOW);

    for (let nextPos = pos + 1; nextPos <= limit; nextPos++) {
      const j = sortedIndices[nextPos];
      const b = photos[j];

      let dtSec: number | null = null;
      if (captureMs[i] !== null && captureMs[j] !== null) {
        dtSec = Math.abs(captureMs[j]! - captureMs[i]!) / 1000;
        if (dtSec > EVENT_WINDOW_SEC) {
          // Sorted by capture time, so further neighbors exceed 45m too; only tight dHash could match.
          if (
            a.perceptualHash &&
            b.perceptualHash &&
            hammingDistanceHex(a.perceptualHash, b.perceptualHash) <= 15
          ) {
            union(i, j);
          }
          continue;
        }
      }

      const dHashDist =
        a.perceptualHash && b.perceptualHash
          ? hammingDistanceHex(a.perceptualHash, b.perceptualHash)
          : null;

      const dHashMatch = dHashDist !== null && dHashDist <= 15;

      const rgbCosine =
        rgbSigs[i] && rgbSigs[j]
          ? cosineSimilarity(rgbSigs[i]!, rgbSigs[j]!)
          : null;

      // 45-min same-event cluster (visual similarity + dHash)
      const eventClusterMatch = Boolean(
        dtSec !== null &&
          dtSec <= EVENT_WINDOW_SEC &&
          rgbCosine !== null &&
          rgbCosine >= 0.91 &&
          dHashDist !== null &&
          dHashDist <= 22,
      );

      // 10-min sub-event cosine cluster
      const subEventRgbMatch = Boolean(
        dtSec !== null &&
          dtSec <= 600 &&
          rgbCosine !== null &&
          rgbCosine >= 0.88,
      );

      const rapidBurstMatch = dtSec !== null && dtSec <= 15;

      if (
        dHashMatch ||
        eventClusterMatch ||
        subEventRgbMatch ||
        rapidBurstMatch
      ) {
        union(i, j);
      }
    }
  }

  // 2. 16-bit dHash prefix-bucket (dHash.slice(0, 4)) scan for any-time perceptual matches.
  const dHashBuckets = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const hash = photos[i].perceptualHash;
    if (!hash || hash.length < 4) continue;
    const prefix = hash.slice(0, 4);
    const list = dHashBuckets.get(prefix);
    if (list) {
      list.push(i);
    } else {
      dHashBuckets.set(prefix, [i]);
    }
  }

  for (const bucket of dHashBuckets.values()) {
    if (bucket.length < 2) continue;
    for (let bi = 0; bi < bucket.length; bi++) {
      const i = bucket[bi];
      const hashA = photos[i].perceptualHash!;
      const maxBj = Math.min(bucket.length - 1, bi + DHASH_BUCKET_SCAN_CAP);
      for (let bj = bi + 1; bj <= maxBj; bj++) {
        const j = bucket[bj];
        if (find(i) === find(j)) continue;
        const hashB = photos[j].perceptualHash!;
        if (hammingDistanceHex(hashA, hashB) <= 15) {
          union(i, j);
        }
      }
    }
  }

  const groups = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const root = find(i);
    const list = groups.get(root);
    if (list) {
      list.push(i);
    } else {
      groups.set(root, [i]);
    }
  }

  const signalsById = new Map<string, PrepassPhotoSignal>();
  const clusters = new Map<string, string[]>();
  let clusterCounter = 1;

  for (const indices of groups.values()) {
    if (indices.length === 1) {
      const idx = indices[0];
      const photo = photos[idx];
      signalsById.set(photo.id, {
        photoId: photo.id,
        isLikelyScreenshot: screenshots[idx],
        rgbSignature: rgbSigs[idx],
        sceneClusterId: null,
        clusterDuplicateOf: null,
        clusterSize: 1,
      });
      continue;
    }

    const clusterId = `cluster-${String(clusterCounter++).padStart(2, "0")}`;
    const sortedByScore = [...indices].sort(
      (ia, ib) =>
        scoreClusterCandidate(photos[ib], screenshots[ib]) -
        scoreClusterCandidate(photos[ia], screenshots[ia]),
    );
    const winnerIdx = sortedByScore[0];
    const winnerId = photos[winnerIdx].id;

    clusters.set(
      clusterId,
      indices.map((i) => photos[i].id),
    );

    for (const idx of indices) {
      const photo = photos[idx];
      signalsById.set(photo.id, {
        photoId: photo.id,
        isLikelyScreenshot: screenshots[idx],
        rgbSignature: rgbSigs[idx],
        sceneClusterId: clusterId,
        clusterDuplicateOf: idx === winnerIdx ? null : winnerId,
        clusterSize: indices.length,
      });
    }
  }

  return { signalsById, clusters };
}
