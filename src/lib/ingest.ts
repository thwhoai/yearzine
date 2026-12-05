import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import heicConvert from "heic-convert";
import sharp from "sharp";

import { extractPhotoMetadata } from "./exif";
import { resolveLocationLabel } from "./gazetteer";
import type { GeoPoint, PhotoAsset } from "./schema";

export interface ClientPhotoMetadata {
  capturedAt?: string | null;
  gps?: { latitude: number; longitude: number } | null;
  isIphone?: boolean;
  originalWidth?: number | null;
  originalHeight?: number | null;
}

export interface RawPhotoInput {
  id?: string;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  /** Optional pre-hosted public URL (e.g. /demo-photos/01.jpg). */
  publicUrl?: string;
  /** Optional upstream camera-model hint (e.g. Google Photos Picker mediaFileMetadata). */
  isIphone?: boolean;
  /** Optional EXIF/dimension metadata extracted on-device before 512px downscale. */
  clientMeta?: ClientPhotoMetadata;
}

export interface SkippedPhotoItem {
  fileName: string;
  reason: string;
}

export interface IngestPhotoReport {
  assets: PhotoAsset[];
  skipped: SkippedPhotoItem[];
}

const INGEST_CONCURRENCY = 12;
const HEIC_FTYP_BRANDS = new Set(["heic", "heix", "mif1", "msf1"]);

function isHeicInput(
  buffer: Buffer,
  mimeType: string,
  fileName: string,
): boolean {
  if (/^image\/hei[cf](-sequence)?$/i.test(mimeType.trim())) {
    return true;
  }
  if (/\.(heic|heif)$/i.test(fileName.trim())) {
    return true;
  }
  if (buffer.length >= 12 && buffer.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = buffer.subarray(8, 12).toString("ascii").toLowerCase();
    if (HEIC_FTYP_BRANDS.has(brand)) {
      return true;
    }
  }
  return false;
}

function normalizeClientCapturedAt(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function normalizeClientGps(
  gps: { latitude: number; longitude: number } | null | undefined,
): GeoPoint | null {
  if (!gps) return null;
  if (
    typeof gps.latitude === "number" &&
    typeof gps.longitude === "number" &&
    Number.isFinite(gps.latitude) &&
    Number.isFinite(gps.longitude) &&
    gps.latitude >= -90 &&
    gps.latitude <= 90 &&
    gps.longitude >= -180 &&
    gps.longitude <= 180
  ) {
    return { latitude: gps.latitude, longitude: gps.longitude };
  }
  return null;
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
 * and sharpness/luma metrics directly from the small auto-oriented 512px buffer.
 */
async function computeDHashAndClarityFromThumb(thumbBuffer: Buffer): Promise<{
  dHash: string | null;
  clarityScore: number;
  meanLuma: number;
}> {
  try {
    const [{ data: gray9x8 }, { data: gray128 }] = await Promise.all([
      sharp(thumbBuffer)
        .grayscale()
        .resize(9, 8, { fit: "fill" })
        .raw()
        .toBuffer({ resolveWithObject: true }),
      sharp(thumbBuffer)
        .grayscale()
        .resize(128, 128, { fit: "fill" })
        .raw()
        .toBuffer({ resolveWithObject: true }),
    ]);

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

    return { dHash: hex, clarityScore, meanLuma };
  } catch {
    return {
      dHash: null,
      clarityScore: 50,
      meanLuma: 128,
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

async function processSinglePhoto(
  file: RawPhotoInput,
  sessionId: string,
  originalsDir: string,
  thumbsDir: string,
): Promise<PhotoAsset> {
  const id =
    file.id ??
    `${path.parse(file.fileName).name.replace(/[^a-zA-Z0-9_-]/g, "") || "photo"}-${crypto.randomBytes(3).toString("hex")}`;

  const isHeic = isHeicInput(file.buffer, file.mimeType, file.fileName);

  // Extract EXIF from the raw container (including raw .heic) BEFORE pixel decode.
  const exif = await extractPhotoMetadata(file.buffer, file.fileName);

  const pixelBuffer = isHeic
    ? Buffer.from(
        await heicConvert({
          buffer: file.buffer,
          format: "JPEG",
          quality: 0.9,
        }),
      )
    : file.buffer;

  const [meta, thumbBuffer] = await Promise.all([
    sharp(pixelBuffer).metadata(),
    sharp(pixelBuffer)
      .rotate()
      .resize({
        width: 512,
        height: 512,
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({ quality: 76, mozjpeg: true })
      .toBuffer(),
  ]);

  const thumbPath = path.join(thumbsDir, `${id}.jpg`);
  const origWritePromise = file.publicUrl
    ? Promise.resolve()
    : (async () => {
        const origPath = path.join(originalsDir, `${id}.jpg`);
        if (
          !isHeic &&
          (file.mimeType === "image/jpeg" || file.mimeType === "image/jpg")
        ) {
          await fs.writeFile(origPath, pixelBuffer);
        } else {
          await sharp(pixelBuffer)
            .rotate()
            .jpeg({ quality: 92, mozjpeg: true })
            .toFile(origPath);
        }
      })();

  const [visual] = await Promise.all([
    computeDHashAndClarityFromThumb(thumbBuffer),
    fs.writeFile(thumbPath, thumbBuffer),
    origWritePromise,
  ]);

  const orientation = meta.orientation ?? exif.orientation;
  const swapAxes =
    !isHeic && orientation !== null && orientation >= 5 && orientation <= 8;
  const rawW = meta.width ?? exif.width;
  const rawH = meta.height ?? exif.height;
  const decodedWidth = swapAxes ? rawH : rawW;
  const decodedHeight = swapAxes ? rawW : rawH;
  const width =
    file.clientMeta?.originalWidth && file.clientMeta.originalWidth > 0
      ? Math.round(file.clientMeta.originalWidth)
      : decodedWidth;
  const height =
    file.clientMeta?.originalHeight && file.clientMeta.originalHeight > 0
      ? Math.round(file.clientMeta.originalHeight)
      : decodedHeight;
  const aspectRatio =
    width && height ? Number((width / height).toFixed(3)) : null;

  const capturedAt =
    exif.capturedAt ?? normalizeClientCapturedAt(file.clientMeta?.capturedAt);
  const gps = exif.gps ?? normalizeClientGps(file.clientMeta?.gps);

  return {
    id,
    fileName: file.fileName,
    mimeType: "image/jpeg",
    url:
      file.publicUrl ??
      `/api/sessions/${encodeURIComponent(sessionId)}/photos/${encodeURIComponent(id)}?variant=orig`,
    thumbUrl: `/api/sessions/${encodeURIComponent(sessionId)}/photos/${encodeURIComponent(id)}?variant=thumb`,
    capturedAt,
    dateStamp: formatDateStamp(capturedAt),
    timeStamp: formatTimeStamp(capturedAt),
    monthIndex: getMonthIndex(capturedAt),
    gps,
    locationLabel: resolveLocationLabel(gps),
    width,
    height,
    aspectRatio,
    orientation,
    perceptualHash: visual.dHash,
    burstGroupId: null,
    clarityScore: visual.clarityScore,
    meanLuma: visual.meanLuma,
    isIphone: Boolean(
      file.isIphone || exif.isIphone || file.clientMeta?.isIphone,
    ),
  };
}

/**
 * Parallel bounded photo ingestion (CONCURRENCY = 8) with per-file resilience:
 * single-decode 512px thumb generation, dHash/clarity from thumb, offline city lookup,
 * chronological sorting, and burst-group detection.
 */
export async function ingestPhotoBuffersWithReport(
  files: RawPhotoInput[],
  sessionId: string,
  sessionDir: string,
): Promise<IngestPhotoReport> {
  const originalsDir = path.join(sessionDir, "originals");
  const thumbsDir = path.join(sessionDir, "thumbs");
  await fs.mkdir(originalsDir, { recursive: true });
  await fs.mkdir(thumbsDir, { recursive: true });

  const assets: PhotoAsset[] = [];
  const skipped: SkippedPhotoItem[] = [];

  let cursor = 0;
  const workerCount = Math.min(INGEST_CONCURRENCY, Math.max(1, files.length));
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (cursor < files.length) {
        const idx = cursor++;
        const file = files[idx];
        try {
          const asset = await processSinglePhoto(
            file,
            sessionId,
            originalsDir,
            thumbsDir,
          );
          assets.push(asset);
        } catch (err) {
          const reason =
            err instanceof Error ? err.message : "Unsupported or unreadable image";
          skipped.push({ fileName: file.fileName, reason });
        }
      }
    }),
  );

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

  return { assets, skipped };
}

export async function ingestPhotoBuffers(
  files: RawPhotoInput[],
  sessionId: string,
  sessionDir: string,
): Promise<PhotoAsset[]> {
  const { assets } = await ingestPhotoBuffersWithReport(
    files,
    sessionId,
    sessionDir,
  );
  return assets;
}
