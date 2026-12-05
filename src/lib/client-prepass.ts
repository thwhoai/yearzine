"use client";

import type { GeoPoint } from "@/lib/schema";

const PREPASS_CONCURRENCY = 16;
const MAX_PREPASS_CANDIDATES = 550;
const EXIF_SLICE_BYTES = 65536;
const THUMB_MAX_DIM = 512;
const THUMB_QUALITY = 0.78;

export interface ClientMetaPayload {
  fileName: string;
  capturedAt: string | null;
  gps: GeoPoint | null;
  isIphone: boolean;
  originalWidth: number | null;
  originalHeight: number | null;
}

export interface PrepassCandidate {
  uploadFile: File;
  clientMeta: ClientMetaPayload;
  tempKey: string;
}

export interface BrowserArchivePrepassResult {
  rawCount: number;
  prepassCutCount: number;
  candidates: PrepassCandidate[];
  originalFileByTempKey: Map<string, File>;
}

interface ScreenedItem {
  idx: number;
  file: File;
  tempKey: string;
  capturedAt: string | null;
  capturedAtMs: number;
  monthKey: string;
  gps: GeoPoint | null;
  isIphone: boolean;
  originalWidth: number | null;
  originalHeight: number | null;
  dHash: string | null;
  score: number;
  needsServerDecode: boolean;
}

function isHeicLike(file: File): boolean {
  if (/image\/hei[cf]/i.test(file.type)) return true;
  return /\.(heic|heif)$/i.test(file.name);
}

async function runPool<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
  signal?: AbortSignal
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  const runWorker = async () => {
    while (true) {
      if (signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      const current = nextIndex++;
      if (current >= items.length) return;
      results[current] = await worker(items[current], current);
    }
  };

  const count = Math.min(concurrency, Math.max(1, items.length));
  await Promise.all(Array.from({ length: count }, () => runWorker()));
  return results;
}

async function readExifHeader(file: File): Promise<{
  capturedAt: string | null;
  capturedAtMs: number;
  gps: GeoPoint | null;
  isIphone: boolean;
}> {
  const fallbackMs = Number.isFinite(file.lastModified) && file.lastModified > 0
    ? file.lastModified
    : Date.now();
  const fallbackIso = new Date(fallbackMs).toISOString();

  try {
    const slice = file.slice(0, EXIF_SLICE_BYTES);
    const buffer = await slice.arrayBuffer();
    const exifrMod = await import("exifr");
    const parseFn = exifrMod.default?.parse ?? exifrMod.parse;
    const raw = (await parseFn(buffer, {
      tiff: true,
      exif: true,
      gps: true,
    })) as Record<string, unknown> | undefined;

    if (!raw) {
      return { capturedAt: fallbackIso, capturedAtMs: fallbackMs, gps: null, isIphone: false };
    }

    const dtCandidate =
      raw.DateTimeOriginal ?? raw.CreateDate ?? raw.ModifyDate ?? null;
    let capturedAt = fallbackIso;
    let capturedAtMs = fallbackMs;
    if (dtCandidate instanceof Date && !Number.isNaN(dtCandidate.getTime())) {
      capturedAt = dtCandidate.toISOString();
      capturedAtMs = dtCandidate.getTime();
    } else if (typeof dtCandidate === "string") {
      const parsed = new Date(dtCandidate);
      if (!Number.isNaN(parsed.getTime())) {
        capturedAt = parsed.toISOString();
        capturedAtMs = parsed.getTime();
      }
    }

    const lat = typeof raw.latitude === "number" ? raw.latitude : null;
    const lon = typeof raw.longitude === "number" ? raw.longitude : null;
    const gps =
      lat !== null &&
      lon !== null &&
      Number.isFinite(lat) &&
      Number.isFinite(lon) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lon) <= 180
        ? { latitude: lat, longitude: lon }
        : null;

    const make = typeof raw.Make === "string" ? raw.Make : "";
    const model = typeof raw.Model === "string" ? raw.Model : "";
    const isIphone = /apple/i.test(make) || /^iphone/i.test(model.trim());

    return { capturedAt, capturedAtMs, gps, isIphone };
  } catch {
    return {
      capturedAt: fallbackIso,
      capturedAtMs: fallbackMs,
      gps: null,
      isIphone: false,
    };
  }
}

function get2dCanvas(width: number, height: number): {
  canvas: OffscreenCanvas | HTMLCanvasElement;
  ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
} {
  if (typeof OffscreenCanvas !== "undefined") {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d");
    if (ctx) return { canvas, ctx };
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context unavailable in browser.");
  }
  return { canvas, ctx };
}

async function canvasToJpegBlob(
  canvas: OffscreenCanvas | HTMLCanvasElement,
  quality: number
): Promise<Blob> {
  if (typeof OffscreenCanvas !== "undefined" && canvas instanceof OffscreenCanvas) {
    return canvas.convertToBlob({ type: "image/jpeg", quality });
  }
  return new Promise<Blob>((resolve, reject) => {
    (canvas as HTMLCanvasElement).toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Canvas JPEG encoding returned null."));
      },
      "image/jpeg",
      quality
    );
  });
}

function computeDHashAndMetrics(bitmap: ImageBitmap): {
  dHash: string;
  meanLuma: number;
  sharpness: number;
} {
  // 9x8 dHash
  const { ctx: hashCtx } = get2dCanvas(9, 8);
  hashCtx.drawImage(bitmap, 0, 0, 9, 8);
  const hashData = hashCtx.getImageData(0, 0, 9, 8).data;
  const lumaAt = (idx: number) =>
    0.299 * hashData[idx] + 0.587 * hashData[idx + 1] + 0.114 * hashData[idx + 2];

  let bits = "";
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const left = lumaAt((y * 9 + x) * 4);
      const right = lumaAt((y * 9 + x + 1) * 4);
      bits += left > right ? "1" : "0";
    }
  }
  let hex = "";
  for (let i = 0; i < 64; i += 4) {
    hex += Number.parseInt(bits.slice(i, i + 4), 2).toString(16);
  }

  // 48x48 sharpness + luma check
  const w = 48;
  const h = 48;
  const { ctx: metricCtx } = get2dCanvas(w, h);
  metricCtx.drawImage(bitmap, 0, 0, w, h);
  const pixels = metricCtx.getImageData(0, 0, w, h).data;
  let lumaSum = 0;
  let edgeSum = 0;
  let samples = 0;

  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      const l = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
      const rIdx = i + 4;
      const bIdx = i + w * 4;
      const lr =
        0.299 * pixels[rIdx] +
        0.587 * pixels[rIdx + 1] +
        0.114 * pixels[rIdx + 2];
      const lb =
        0.299 * pixels[bIdx] +
        0.587 * pixels[bIdx + 1] +
        0.114 * pixels[bIdx + 2];
      lumaSum += l;
      edgeSum += Math.abs(l - lr) + Math.abs(l - lb);
      samples++;
    }
  }

  const meanLuma = samples > 0 ? lumaSum / samples : 128;
  const sharpness = samples > 0 ? edgeSum / samples : 25;
  return { dHash: hex, meanLuma, sharpness };
}

function hammingDistanceHex(a: string, b: string): number {
  if (a.length !== b.length) return 64;
  let dist = 0;
  for (let i = 0; i < a.length; i++) {
    let x = Number.parseInt(a[i], 16) ^ Number.parseInt(b[i], 16);
    while (x > 0) {
      dist += x & 1;
      x >>= 1;
    }
  }
  return dist;
}

/**
 * Encodes a browser-decodable File to a scaled JPEG File (`maxDim` longest edge),
 * or returns the raw File untouched when browser decode fails (e.g. `.heic`).
 */
export async function encodeResizedJpegFile(
  file: File,
  uploadName: string,
  maxDim: number,
  quality: number
): Promise<File> {
  if (isHeicLike(file)) {
    return new File([file], uploadName, {
      type: file.type || "image/heic",
      lastModified: file.lastModified,
    });
  }
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file);
    const longest = Math.max(bitmap.width, bitmap.height);
    const scale = longest > maxDim ? maxDim / longest : 1;
    const outW = Math.max(1, Math.round(bitmap.width * scale));
    const outH = Math.max(1, Math.round(bitmap.height * scale));
    const { canvas, ctx } = get2dCanvas(outW, outH);
    ctx.drawImage(bitmap, 0, 0, outW, outH);
    const blob = await canvasToJpegBlob(canvas, quality);
    return new File([blob], uploadName, {
      type: "image/jpeg",
      lastModified: file.lastModified,
    });
  } catch {
    return new File([file], uploadName, {
      type: file.type || "image/jpeg",
      lastModified: file.lastModified,
    });
  } finally {
    bitmap?.close();
  }
}

/**
 * On-device browser pre-pass for massive 250–12,000 photo archives.
 * Extracts EXIF from 64KB slices, rejects tall screenshots & burst twins,
 * picks up to 550 month-stratified sharp candidates, and encodes lightweight
 * 512px JPEGs for upload while retaining original Files for selective promotion.
 */
export async function runBrowserArchivePrepass(
  files: File[],
  onProgress?: (phase: "screening" | "encoding", current: number, total: number) => void,
  signal?: AbortSignal
): Promise<BrowserArchivePrepassResult> {
  const rawCount = files.length;
  let screenedCount = 0;

  const screened = await runPool<File, ScreenedItem | null>(
    files,
    PREPASS_CONCURRENCY,
    async (file, idx) => {
      const exif = await readExifHeader(file);
      const monthKey = exif.capturedAt ? exif.capturedAt.slice(0, 7) : "undated";
      const safeBase = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const tempKey = `c${String(idx + 1).padStart(5, "0")}-${safeBase}`;

      let item: ScreenedItem | null = null;
      if (isHeicLike(file)) {
        item = {
          idx,
          file,
          tempKey,
          capturedAt: exif.capturedAt,
          capturedAtMs: exif.capturedAtMs,
          monthKey,
          gps: exif.gps,
          isIphone: exif.isIphone,
          originalWidth: null,
          originalHeight: null,
          dHash: null,
          score: exif.isIphone ? 62 : 55,
          needsServerDecode: true,
        };
      } else {
        let bitmap: ImageBitmap | null = null;
        try {
          bitmap = await createImageBitmap(file);
          const origW = bitmap.width;
          const origH = bitmap.height;
          const aspect = origH > 0 ? origW / origH : 1;

          // Reject tall mobile screenshots or ultra-wide banners
          if (aspect >= 0.52 && aspect <= 2.15) {
            const { dHash, meanLuma, sharpness } = computeDHashAndMetrics(bitmap);
            if (meanLuma >= 26 && sharpness >= 8) {
              const score = Math.min(100, sharpness * 1.4 + (exif.gps ? 8 : 0));
              item = {
                idx,
                file,
                tempKey: tempKey.replace(/\.[^.]+$/, ".jpg"),
                capturedAt: exif.capturedAt,
                capturedAtMs: exif.capturedAtMs,
                monthKey,
                gps: exif.gps,
                isIphone: exif.isIphone,
                originalWidth: origW,
                originalHeight: origH,
                dHash,
                score,
                needsServerDecode: false,
              };
            }
          }
        } catch {
          // If decode fails cleanly, let server try only if HEIC-like; else skip corrupt frame
          item = null;
        } finally {
          bitmap?.close();
        }
      }

      screenedCount++;
      if (screenedCount % 20 === 0 || screenedCount === rawCount) {
        onProgress?.("screening", screenedCount, rawCount);
      }
      return item;
    },
    signal
  );

  // Deduplicate chronological bursts (<=15s) & dHash twins (<=14)
  const valid = screened
    .filter((s): s is ScreenedItem => s !== null)
    .sort((a, b) => a.capturedAtMs - b.capturedAtMs);

  const deduped: ScreenedItem[] = [];
  for (const item of valid) {
    let duplicateOfIdx = -1;
    const windowStart = Math.max(0, deduped.length - 35);
    for (let j = deduped.length - 1; j >= windowStart; j--) {
      const prev = deduped[j];
      const dtSec = Math.abs(item.capturedAtMs - prev.capturedAtMs) / 1000;
      const sameRapidBurst = dtSec <= 15;
      const sameDHash =
        item.dHash !== null &&
        prev.dHash !== null &&
        hammingDistanceHex(item.dHash, prev.dHash) <= 14;
      if (sameRapidBurst || sameDHash) {
        duplicateOfIdx = j;
        break;
      }
    }

    if (duplicateOfIdx >= 0) {
      if (item.score > deduped[duplicateOfIdx].score) {
        deduped[duplicateOfIdx] = item;
      }
    } else {
      deduped.push(item);
    }
  }

  // Month-stratified shortlist up to 550 sharpest frames
  const byMonth = new Map<string, ScreenedItem[]>();
  for (const item of deduped) {
    const list = byMonth.get(item.monthKey) ?? [];
    list.push(item);
    byMonth.set(item.monthKey, list);
  }
  for (const list of byMonth.values()) {
    list.sort((a, b) => b.score - a.score);
  }

  const chosen: ScreenedItem[] = [];
  const monthQueues = Array.from(byMonth.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, list]) => list);

  let cursor = 0;
  while (chosen.length < MAX_PREPASS_CANDIDATES) {
    let pushedInRound = false;
    for (const queue of monthQueues) {
      if (cursor < queue.length) {
        chosen.push(queue[cursor]);
        pushedInRound = true;
        if (chosen.length >= MAX_PREPASS_CANDIDATES) break;
      }
    }
    if (!pushedInRound) break;
    cursor++;
  }

  chosen.sort((a, b) => a.capturedAtMs - b.capturedAtMs);

  // Encode 512px thumbnails ONLY for the <=550 chosen candidates
  let encodedCount = 0;
  const originalFileByTempKey = new Map<string, File>();

  const candidates = await runPool<ScreenedItem, PrepassCandidate>(
    chosen,
    PREPASS_CONCURRENCY,
    async (item) => {
      const uploadFile = item.needsServerDecode
        ? new File([item.file], item.tempKey, {
            type: item.file.type || "image/heic",
            lastModified: item.file.lastModified,
          })
        : await encodeResizedJpegFile(
            item.file,
            item.tempKey,
            THUMB_MAX_DIM,
            THUMB_QUALITY
          );

      originalFileByTempKey.set(item.tempKey, item.file);
      encodedCount++;
      if (encodedCount % 15 === 0 || encodedCount === chosen.length) {
        onProgress?.("encoding", encodedCount, chosen.length);
      }

      return {
        uploadFile,
        tempKey: item.tempKey,
        clientMeta: {
          fileName: item.tempKey,
          capturedAt: item.capturedAt,
          gps: item.gps,
          isIphone: item.isIphone,
          originalWidth: item.originalWidth,
          originalHeight: item.originalHeight,
        },
      };
    },
    signal
  );

  return {
    rawCount,
    prepassCutCount: Math.max(0, rawCount - candidates.length),
    candidates,
    originalFileByTempKey,
  };
}
