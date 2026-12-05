import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import type { RawPhotoInput } from "@/lib/ingest";
import type { PhotoAsset } from "@/lib/schema";
import {
  appendPhotosToSession,
  createEmptySession,
  getSessionRecord,
  saveSessionRecord,
  type SessionRecord,
} from "@/lib/session-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PICKER_MEDIA_ITEMS_URL = "https://photospicker.googleapis.com/v1/mediaItems";
const MAX_IMPORT_ITEMS = 1000;
const DOWNLOAD_CONCURRENCY = 8;
const INGEST_CHUNK_SIZE = 25;
const PER_PHOTO_TIMEOUT_MS = 12_000;
const HEARTBEAT_INTERVAL_MS = 4_000;

const importBodySchema = z.object({
  pickerId: z.string().trim().min(1),
  sessionId: z.string().trim().min(1).optional(),
});

interface PickerMediaItem {
  id?: string;
  createTime?: string;
  type?: string;
  mediaFile?: {
    baseUrl?: string;
    mimeType?: string;
    filename?: string;
    mediaFileMetadata?: {
      cameraMake?: string;
      cameraModel?: string;
    };
  };
}

interface PickerMediaListResponse {
  mediaItems?: PickerMediaItem[];
  nextPageToken?: string;
}

type ImportStreamEvent =
  | {
      type: "heartbeat";
    }
  | {
      type: "progress";
      phase: "downloading" | "ingesting";
      current: number;
      total: number;
    }
  | {
      type: "complete";
      sessionId: string;
      photos: PhotoAsset[];
      truncatedCount: number;
      skippedCount: number;
    }
  | {
      type: "error";
      message: string;
      status?: number;
    };

function extractBearerToken(request: NextRequest): string | null {
  const authHeader = request.headers.get("authorization");
  if (!authHeader) return null;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  return match?.[1]?.trim() || null;
}

async function readUpstreamError(res: Response): Promise<string> {
  const text = await res.text();
  if (!text) return `Google Photos Picker returned HTTP ${res.status}.`;
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string }; message?: string };
    return (
      parsed.error?.message ||
      parsed.message ||
      `Google Photos Picker returned HTTP ${res.status}.`
    );
  } catch {
    return text.slice(0, 300);
  }
}

function normalizeIsoTimestamp(raw: string | undefined): string | null {
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function formatDateStamp(iso: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const yy = String(d.getUTCFullYear()).slice(-2);
  return `${dd}/${mm}/${yy}`;
}

function formatTimeStamp(iso: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const min = String(d.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${min}`;
}

function getMonthIndex(iso: string): number | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.getUTCMonth() + 1;
}

function detectIphoneFromPickerMetadata(item: PickerMediaItem): boolean {
  const make = item.mediaFile?.mediaFileMetadata?.cameraMake ?? "";
  const model = item.mediaFile?.mediaFileMetadata?.cameraModel ?? "";
  return /apple/i.test(make) || /^iphone/i.test(model.trim());
}

function selectSizeSuffix(total: number): string {
  if (total > 200) return "=w1280-h1280";
  if (total > 80) return "=w1600-h1600";
  return "=w2048-h2048";
}

function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) {
    return Promise.reject(new DOMException("Aborted", "AbortError"));
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

type FetchPhotoResult =
  | { ok: true; buffer: Buffer; mimeType: string | null }
  | { ok: false; status: number };

async function fetchPhotoWithTimeout(
  url: string,
  token: string,
  signal: AbortSignal,
): Promise<FetchPhotoResult> {
  const combinedSignal = AbortSignal.any([
    signal,
    AbortSignal.timeout(PER_PHOTO_TIMEOUT_MS),
  ]);

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal: combinedSignal,
  });

  if (!res.ok) {
    return { ok: false, status: res.status };
  }

  const arrayBuffer = await res.arrayBuffer();
  const contentType = res.headers.get("content-type")?.split(";")[0]?.trim() || null;
  const buffer = Buffer.from(arrayBuffer);
  if (buffer.byteLength === 0) {
    return { ok: false, status: 502 };
  }

  return { ok: true, buffer, mimeType: contentType };
}

async function downloadPickerPhoto(
  baseUrl: string,
  token: string,
  sizeSuffix: string,
  signal: AbortSignal,
): Promise<{ buffer: Buffer; mimeType: string | null }> {
  const sizedUrl = `${baseUrl}${sizeSuffix}`;

  let firstAttempt: FetchPhotoResult | null = null;
  let threwTransient = false;

  try {
    firstAttempt = await fetchPhotoWithTimeout(sizedUrl, token, signal);
  } catch (err) {
    if (signal.aborted) throw err;
    threwTransient = true;
  }

  if (firstAttempt?.ok) {
    return { buffer: firstAttempt.buffer, mimeType: firstAttempt.mimeType };
  }

  const shouldRetrySized =
    threwTransient ||
    (firstAttempt !== null &&
      (firstAttempt.status === 429 ||
        (firstAttempt.status >= 500 && firstAttempt.status <= 599)));

  if (shouldRetrySized) {
    const jitterMs = 400 + Math.random() * 300;
    await sleepWithAbort(jitterMs, signal);
    const retryAttempt = await fetchPhotoWithTimeout(sizedUrl, token, signal);
    if (retryAttempt.ok) {
      return { buffer: retryAttempt.buffer, mimeType: retryAttempt.mimeType };
    }
    throw new Error(
      `Failed to download selected photo after retry (HTTP ${retryAttempt.status}).`,
    );
  }

  if (firstAttempt && (firstAttempt.status === 400 || firstAttempt.status === 404)) {
    const fallbackAttempt = await fetchPhotoWithTimeout(
      `${baseUrl}=d`,
      token,
      signal,
    );
    if (fallbackAttempt.ok) {
      return {
        buffer: fallbackAttempt.buffer,
        mimeType: fallbackAttempt.mimeType,
      };
    }
    throw new Error(
      `Failed to download selected photo fallback (HTTP ${fallbackAttempt.status}).`,
    );
  }

  throw new Error(
    `Failed to download selected photo (HTTP ${firstAttempt?.status ?? 502}).`,
  );
}

function sortPhotosChronologically(photos: PhotoAsset[]): PhotoAsset[] {
  return [...photos].sort((a, b) => {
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
}

async function downloadChunkWithPool(
  chunkItems: PickerMediaItem[],
  offsetBase: number,
  token: string,
  sizeSuffix: string,
  signal: AbortSignal,
  onItemComplete: () => void,
): Promise<{
  rawInputs: RawPhotoInput[];
  createTimeByAssetId: Map<string, string>;
  isIphoneByAssetId: Map<string, boolean>;
  skippedCount: number;
}> {
  const chunkLen = chunkItems.length;
  const results = new Array<RawPhotoInput | null>(chunkLen).fill(null);
  const createTimeByAssetId = new Map<string, string>();
  const isIphoneByAssetId = new Map<string, boolean>();
  let nextIndex = 0;
  let skippedCount = 0;

  async function worker() {
    while (true) {
      if (signal.aborted) return;
      const idx = nextIndex++;
      if (idx >= chunkLen) return;

      const item = chunkItems[idx];
      const baseUrl = item?.mediaFile?.baseUrl;
      if (!baseUrl) {
        skippedCount++;
        onItemComplete();
        continue;
      }

      try {
        const { buffer, mimeType } = await downloadPickerPhoto(
          baseUrl,
          token,
          sizeSuffix,
          signal,
        );
        const id = `gp-${crypto.randomBytes(5).toString("hex")}`;
        const fileName =
          item.mediaFile?.filename?.trim() ||
          `google-photo-${offsetBase + idx + 1}.jpg`;
        const resolvedMime =
          mimeType || item.mediaFile?.mimeType || "image/jpeg";
        const iso = normalizeIsoTimestamp(item.createTime);
        if (iso) {
          createTimeByAssetId.set(id, iso);
        }
        if (detectIphoneFromPickerMetadata(item)) {
          isIphoneByAssetId.set(id, true);
        }
        results[idx] = {
          id,
          fileName,
          mimeType: resolvedMime,
          buffer,
        };
      } catch (err) {
        if (signal.aborted) return;
        if (err instanceof Error && err.name === "AbortError") return;
        skippedCount++;
      } finally {
        if (!signal.aborted) {
          onItemComplete();
        }
      }
    }
  }

  const workerCount = Math.min(DOWNLOAD_CONCURRENCY, Math.max(1, chunkLen));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  const rawInputs = results.filter((entry): entry is RawPhotoInput => entry !== null);
  return { rawInputs, createTimeByAssetId, isIphoneByAssetId, skippedCount };
}

async function ingestAndBackfill(
  requestedSessionId: string | undefined,
  rawInputs: RawPhotoInput[],
  createTimeByAssetId: Map<string, string>,
  isIphoneByAssetId: Map<string, boolean>,
): Promise<SessionRecord> {
  let session: SessionRecord | null = requestedSessionId
    ? await getSessionRecord(requestedSessionId)
    : null;
  if (!session) {
    session = await createEmptySession();
  }

  const appended = await appendPhotosToSession(session.sessionId, rawInputs);

  // Backfill capturedAt / dateStamp / timeStamp / monthIndex from Google Photos
  // item.createTime when EXIF inside the Picker JPEG was stripped by Google,
  // and propagate cameraMake/cameraModel iPhone detection.
  let didBackfill = false;
  const backfilledPhotos: PhotoAsset[] = appended.photos.map((photo) => {
    const fallbackIso = createTimeByAssetId.get(photo.id);
    const pickerIsIphone = isIphoneByAssetId.get(photo.id) === true;

    const resolvedCapturedAt = photo.capturedAt ?? fallbackIso ?? null;
    const resolvedDateStamp =
      photo.dateStamp ??
      (resolvedCapturedAt ? formatDateStamp(resolvedCapturedAt) : null);
    const resolvedTimeStamp =
      photo.timeStamp ??
      (resolvedCapturedAt ? formatTimeStamp(resolvedCapturedAt) : null);
    const resolvedMonthIndex =
      photo.monthIndex ??
      (resolvedCapturedAt ? getMonthIndex(resolvedCapturedAt) : null);
    const resolvedIsIphone = photo.isIphone || pickerIsIphone;

    const needsTimestampUpdate =
      resolvedCapturedAt !== photo.capturedAt ||
      resolvedDateStamp !== photo.dateStamp ||
      resolvedTimeStamp !== photo.timeStamp ||
      resolvedMonthIndex !== photo.monthIndex;
    const needsIphoneUpdate = resolvedIsIphone !== photo.isIphone;

    if (needsTimestampUpdate || needsIphoneUpdate) {
      didBackfill = true;
      return {
        ...photo,
        capturedAt: resolvedCapturedAt,
        dateStamp: resolvedDateStamp,
        timeStamp: resolvedTimeStamp,
        monthIndex: resolvedMonthIndex,
        isIphone: resolvedIsIphone,
      };
    }
    return photo;
  });

  const finalPhotos = didBackfill
    ? sortPhotosChronologically(backfilledPhotos)
    : backfilledPhotos;

  const updatedRecord: SessionRecord = {
    ...appended,
    photos: finalPhotos,
  };

  if (didBackfill) {
    await saveSessionRecord(updatedRecord);
  }

  return updatedRecord;
}

async function processItemsInChunks(
  collectedItems: PickerMediaItem[],
  requestedSessionId: string | undefined,
  token: string,
  signal: AbortSignal,
  onDownloadProgress?: (current: number, total: number) => void,
  onFinalIngest?: (ingestedCount: number, total: number) => void,
): Promise<{
  record: SessionRecord | null;
  skippedCount: number;
}> {
  const total = collectedItems.length;
  const sizeSuffix = selectSizeSuffix(total);
  let activeSessionId = requestedSessionId;
  let latestRecord: SessionRecord | null = null;
  let overallCompleted = 0;
  let totalSkipped = 0;
  let totalDownloaded = 0;

  for (let start = 0; start < total; start += INGEST_CHUNK_SIZE) {
    if (signal.aborted) break;
    const chunk = collectedItems.slice(start, start + INGEST_CHUNK_SIZE);
    const isFinalChunk = start + INGEST_CHUNK_SIZE >= total;

    const {
      rawInputs,
      createTimeByAssetId,
      isIphoneByAssetId,
      skippedCount,
    } = await downloadChunkWithPool(
      chunk,
      start,
      token,
      sizeSuffix,
      signal,
      () => {
        overallCompleted++;
        onDownloadProgress?.(overallCompleted, total);
      },
    );

    totalSkipped += skippedCount;
    totalDownloaded += rawInputs.length;

    if (signal.aborted) break;

    if (isFinalChunk && totalDownloaded > 0) {
      onFinalIngest?.(totalDownloaded, total);
    }

    if (rawInputs.length > 0) {
      latestRecord = await ingestAndBackfill(
        activeSessionId,
        rawInputs,
        createTimeByAssetId,
        isIphoneByAssetId,
      );
      activeSessionId = latestRecord.sessionId;
    }
  }

  return { record: latestRecord, skippedCount: totalSkipped };
}

export async function POST(request: NextRequest) {
  const token = extractBearerToken(request);
  if (!token) {
    return NextResponse.json(
      { error: "Missing Authorization Bearer access token." },
      { status: 401 },
    );
  }

  let bodyJson: unknown;
  try {
    bodyJson = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const parsedBody = importBodySchema.safeParse(bodyJson);
  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Request body must include a valid pickerId." },
      { status: 400 },
    );
  }

  const { pickerId, sessionId: requestedSessionId } = parsedBody.data;
  const wantsStream =
    request.nextUrl.searchParams.get("stream") === "1" ||
    request.headers.get("accept")?.includes("application/x-ndjson");

  try {
    const collectedItems: PickerMediaItem[] = [];
    let truncatedCount = 0;
    let nextPageToken: string | undefined;

    do {
      const url = new URL(PICKER_MEDIA_ITEMS_URL);
      url.searchParams.set("sessionId", pickerId);
      url.searchParams.set("pageSize", "100");
      if (nextPageToken) {
        url.searchParams.set("pageToken", nextPageToken);
      }

      const upstream = await fetch(url.toString(), {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
        signal: request.signal,
      });

      if (!upstream.ok) {
        const message = await readUpstreamError(upstream);
        return NextResponse.json({ error: message }, { status: upstream.status });
      }

      const page = (await upstream.json()) as PickerMediaListResponse;
      const items = page.mediaItems ?? [];
      for (const item of items) {
        const isPhoto =
          item.type === "PHOTO" ||
          !item.type ||
          Boolean(item.mediaFile?.mimeType?.startsWith("image/"));
        if (isPhoto && item.mediaFile?.baseUrl) {
          if (collectedItems.length < MAX_IMPORT_ITEMS) {
            collectedItems.push(item);
          } else {
            truncatedCount++;
          }
        }
      }

      if (collectedItems.length >= MAX_IMPORT_ITEMS) {
        if (page.nextPageToken && truncatedCount === 0) {
          truncatedCount = 1;
        }
        nextPageToken = undefined;
      } else {
        nextPageToken = page.nextPageToken;
      }
    } while (nextPageToken);

    if (collectedItems.length === 0) {
      return NextResponse.json(
        { error: "No photos were found in that Google Photos selection." },
        { status: 400 },
      );
    }

    if (wantsStream) {
      const encoder = new TextEncoder();
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          const emit = (event: ImportStreamEvent) => {
            if (request.signal.aborted) return;
            try {
              controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
            } catch {
              // Controller already closed
            }
          };

          const heartbeatTimer = setInterval(() => {
            emit({ type: "heartbeat" });
          }, HEARTBEAT_INTERVAL_MS);

          try {
            emit({
              type: "progress",
              phase: "downloading",
              current: 0,
              total: collectedItems.length,
            });

            const { record, skippedCount } = await processItemsInChunks(
              collectedItems,
              requestedSessionId,
              token,
              request.signal,
              (current, total) => {
                emit({
                  type: "progress",
                  phase: "downloading",
                  current,
                  total,
                });
              },
              (ingestedCount, total) => {
                emit({
                  type: "progress",
                  phase: "ingesting",
                  current: ingestedCount,
                  total,
                });
              },
            );

            if (request.signal.aborted) {
              return;
            }

            if (!record) {
              emit({
                type: "error",
                message:
                  "Failed to download any valid photos from that Google Photos selection.",
                status: 400,
              });
              return;
            }

            emit({
              type: "complete",
              sessionId: record.sessionId,
              photos: record.photos,
              truncatedCount,
              skippedCount,
            });
          } catch (err) {
            if (!request.signal.aborted) {
              emit({
                type: "error",
                message:
                  err instanceof Error
                    ? err.message
                    : "Failed to import Google Photos selection.",
                status: 502,
              });
            }
          } finally {
            clearInterval(heartbeatTimer);
            try {
              controller.close();
            } catch {
              // Already closed
            }
          }
        },
      });

      return new Response(stream, {
        status: 200,
        headers: {
          "Content-Type": "application/x-ndjson; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    const { record, skippedCount } = await processItemsInChunks(
      collectedItems,
      requestedSessionId,
      token,
      request.signal,
    );

    if (!record) {
      return NextResponse.json(
        {
          error:
            "Failed to download any valid photos from that Google Photos selection.",
        },
        { status: 400 },
      );
    }

    return NextResponse.json({
      sessionId: record.sessionId,
      photos: record.photos,
      truncatedCount,
      skippedCount,
    });
  } catch (err) {
    if (request.signal.aborted) {
      return NextResponse.json({ error: "Import cancelled." }, { status: 499 });
    }
    const message =
      err instanceof Error ? err.message : "Failed to import Google Photos selection.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
