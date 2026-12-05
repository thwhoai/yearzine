import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

import { extractPhotoMetadata } from "./exif";
import { resolveLocationLabel } from "./gazetteer";
import type { PhotoAsset } from "./schema";

export interface RawPhotoInput {
  id?: string;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  /** Optional pre-hosted public URL (e.g. /demo-photos/01.jpg). */
  publicUrl?: string;
}

/** Format ISO timestamp deterministically as DD/MM/YY. */
function formatDateStamp(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const yy = String(d.getUTCFullYear()).slice(-2);
  return `${dd}/${mm}/${yy}`;
}

/** Format ISO timestamp deterministically as HH:mm (24h). */
function formatTimeStamp(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const min = String(d.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${min}`;
}

function getMonthIndex(iso: string | null): number | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.getUTCMonth() + 1;
}

/**
 * Computes a 64-bit horizontal gradient perceptual dHash (16 hex chars)
 * from a 9x8 grayscale resize.
 */
async function computeDHashAndClarity(buffer: Buffer): Promise<{
  dHash: string | null;
  clarityScore: number;
  meanLuma: number;
  width: number | null;
  height: number | null;
}> {
  try {
    const rotated = sharp(buffer).rotate();
    const meta = await rotated.metadata();
    const width = meta.width ?? null;
    const height = meta.height ?? null;

    // 9x8 grayscale for 64-bit horizontal gradient dHash
    const { data: gray9x8 } = await sharp(buffer)
      .rotate()
      .grayscale()
      .resize(9, 8, { fit: "fill" })
      .raw()
      .toBuffer({ resolveWithObject: true });

    let bits = "";
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const left = gray9x8[y * 9 + x] ?? 0;
        const right = gray9x8[y * 9 + x + 1] ?? 0;
        bits += left > right ? "1" : "0";
      }
    }
    let hex = "";
    for (let i = 0; i < 64; i += 4) {
      hex += Number.parseInt(bits.slice(i, i + 4), 2).toString(16);
    }

    // Estimate sharpness/clarity via 128x128 gradient energy + luma stats.
    const { data: gray128 } = await sharp(buffer)
      .rotate()
      .grayscale()
      .resize(128, 128, { fit: "fill" })
      .raw()
      .toBuffer({ resolveWithObject: true });

    let lumaSum = 0;
    let edgeSum = 0;
    const len = gray128.length;
    for (let i = 0; i < len; i++) {
      lumaSum += gray128[i];
      if (i % 128 < 127 && i + 128 < len) {
        const gx = Math.abs(gray128[i] - gray128[i + 1]);
        const gy = Math.abs(gray128[i] - gray128[i + 128]);
        edgeSum += gx + gy;
      }
    }
    const meanLuma = Math.round(lumaSum / Math.max(1, len));
    const avgEdge = edgeSum / Math.max(1, len);
    const clarityScore = Math.max(0, Math.min(100, Math.round(avgEdge * 3.8)));

    return { dHash: hex, clarityScore, meanLuma, width, height };
  } catch {
    return {
      dHash: null,
      clarityScore: 50,
      meanLuma: 128,
      width: null,
      height: null,
    };
  }
}

export function hammingDistanceHex(a: string, b: string): number {
  if (a.length !== b.length) return 64;
  let dist = 0;
  for (let i = 0; i < a.length; i++) {
    const xor = Number.parseInt(a[i], 16) ^ Number.parseInt(b[i], 16);
    dist +=
      (xor & 1) + ((xor >> 1) & 1) + ((xor >> 2) & 1) + ((xor >> 3) & 1);
  }
  return dist;
}

/**
 * Deterministic photo ingestion: EXIF parse, orientation-aware dimensions,
 * 512px thumbnail creation, perceptual dHash, offline city lookup,
 * chronological sorting, and burst-group detection.
 */
export async function ingestPhotoBuffers(
  files: RawPhotoInput[],
  sessionId: string,
  sessionDir: string,
): Promise<PhotoAsset[]> {
  const originalsDir = path.join(sessionDir, "originals");
  const thumbsDir = path.join(sessionDir, "thumbs");
  await fs.mkdir(originalsDir, { recursive: true });
  await fs.mkdir(thumbsDir, { recursive: true });

  const assets: PhotoAsset[] = [];

  for (const file of files) {
    const id =
      file.id ??
      `${path.parse(file.fileName).name.replace(/[^a-zA-Z0-9_-]/g, "")}-${crypto.randomBytes(3).toString("hex")}`;

    const [exif, visual] = await Promise.all([
      extractPhotoMetadata(file.buffer, file.fileName),
      computeDHashAndClarity(file.buffer),
    ]);

    const thumbPath = path.join(thumbsDir, `${id}.jpg`);
    await sharp(file.buffer)
      .rotate()
      .resize({ width: 512, height: 512, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 76, mozjpeg: true })
      .toFile(thumbPath);

    if (!file.publicUrl) {
      const origPath = path.join(originalsDir, `${id}.jpg`);
      // Preserve full resolution while normalizing container formats (e.g. PNG/WebP -> JPEG or keep original).
      if (file.mimeType === "image/jpeg" || file.mimeType === "image/jpg") {
        await fs.writeFile(origPath, file.buffer);
      } else {
        await sharp(file.buffer)
          .rotate()
          .jpeg({ quality: 92, mozjpeg: true })
          .toFile(origPath);
      }
    }

    const width = visual.width ?? exif.width;
    const height = visual.height ?? exif.height;
    const aspectRatio =
      width && height ? Number((width / height).toFixed(3)) : null;

    assets.push({
      id,
      fileName: file.fileName,
      mimeType: "image/jpeg",
      url:
        file.publicUrl ??
        `/api/sessions/${encodeURIComponent(sessionId)}/photos/${encodeURIComponent(id)}?variant=orig`,
      thumbUrl: `/api/sessions/${encodeURIComponent(sessionId)}/photos/${encodeURIComponent(id)}?variant=thumb`,
      capturedAt: exif.capturedAt,
      dateStamp: formatDateStamp(exif.capturedAt),
      timeStamp: formatTimeStamp(exif.capturedAt),
      monthIndex: getMonthIndex(exif.capturedAt),
      gps: exif.gps,
      locationLabel: resolveLocationLabel(exif.gps),
      width,
      height,
      aspectRatio,
      orientation: exif.orientation,
      perceptualHash: visual.dHash,
      burstGroupId: null,
      clarityScore: visual.clarityScore,
      meanLuma: visual.meanLuma,
    });
  }

  // Sort chronologically (null dates last, tie-broken by fileName).
  assets.sort((a, b) => {
    if (a.capturedAt && b.capturedAt) {
      const diff =
        new Date(a.capturedAt).getTime() - new Date(b.capturedAt).getTime();
      if (diff !== 0) return diff;
    } else if (a.capturedAt) {
      return -1;
    } else if (b.capturedAt) {
      return 1;
    }
    return a.fileName.localeCompare(b.fileName);
  });

  // Detect burst duplicates within 20 seconds AND perceptual Hamming <= 12.
  let burstCounter = 1;
  for (let i = 1; i < assets.length; i++) {
    const prev = assets[i - 1];
    const curr = assets[i];
    if (
      prev.capturedAt &&
      curr.capturedAt &&
      prev.perceptualHash &&
      curr.perceptualHash
    ) {
      const dtSec = Math.abs(
        (new Date(curr.capturedAt).getTime() -
          new Date(prev.capturedAt).getTime()) /
          1000,
      );
      const dist = hammingDistanceHex(prev.perceptualHash, curr.perceptualHash);
      if (dtSec <= 20 && dist <= 12) {
        const groupId = prev.burstGroupId ?? `burst-${burstCounter++}`;
        prev.burstGroupId = groupId;
        curr.burstGroupId = groupId;
      }
    }
  }

  return assets;
}
