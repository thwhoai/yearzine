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
 * Deterministic visual & temporal pre-pass before LLM curation:
 * - Detects tall/ultra-wide mobile screenshots via aspect ratio
 * - Computes 8x8 RGB spatial signatures (192 dims) from 512px thumbnails
 * - Clusters near-identical / multi-angle burst shots via dHash, RGB cosine, and dtSec
 * - Selects the single sharpest winner per cluster
 */
export async function runCurationPrepass(
  session: SessionRecord,
): Promise<CurationPrepassResult> {
  const photos = session.photos;
  const n = photos.length;

  const screenshots = photos.map((p) => isLikelyScreenshotAspect(p.aspectRatio));
  const captureMs = photos.map(getCaptureTimeMs);
  const rgbSigs = await Promise.all(
    photos.map((p) => computeRgbSignature(session.sessionId, p, session.isDemo)),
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

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = photos[i];
      const b = photos[j];

      const dHashMatch = Boolean(
        a.perceptualHash &&
          b.perceptualHash &&
          hammingDistanceHex(a.perceptualHash, b.perceptualHash) <= 15,
      );

      let dtSec: number | null = null;
      if (captureMs[i] !== null && captureMs[j] !== null) {
        dtSec = Math.abs(captureMs[i]! - captureMs[j]!) / 1000;
      }

      const rgbMatch = Boolean(
        dtSec !== null &&
          dtSec <= 120 &&
          rgbSigs[i] &&
          rgbSigs[j] &&
          cosineSimilarity(rgbSigs[i]!, rgbSigs[j]!) >= 0.88,
      );

      const rapidBurstMatch = dtSec !== null && dtSec <= 12;

      if (dHashMatch || rgbMatch || rapidBurstMatch) {
        union(i, j);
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
