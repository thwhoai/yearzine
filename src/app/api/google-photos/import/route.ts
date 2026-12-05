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
const MAX_IMPORT_ITEMS = 60;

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
  };
}

interface PickerMediaListResponse {
  mediaItems?: PickerMediaItem[];
  nextPageToken?: string;
}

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

async function downloadPickerPhoto(
  baseUrl: string,
  token: string,
): Promise<{ buffer: Buffer; mimeType: string | null }> {
  const headers = { Authorization: `Bearer ${token}` };

  let res = await fetch(`${baseUrl}=w2048-h2048`, {
    headers,
    cache: "no-store",
  });

  if (!res.ok) {
    res = await fetch(`${baseUrl}=d`, {
      headers,
      cache: "no-store",
    });
  }

  if (!res.ok) {
    throw new Error(`Failed to download selected photo (HTTP ${res.status}).`);
  }

  const arrayBuffer = await res.arrayBuffer();
  const contentType = res.headers.get("content-type")?.split(";")[0]?.trim() || null;
  return {
    buffer: Buffer.from(arrayBuffer),
    mimeType: contentType,
  };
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

  try {
    const collectedItems: PickerMediaItem[] = [];
    let nextPageToken: string | undefined;

    do {
      const url = new URL(PICKER_MEDIA_ITEMS_URL);
      url.searchParams.set("sessionId", pickerId);
      url.searchParams.set("pageSize", "50");
      if (nextPageToken) {
        url.searchParams.set("pageToken", nextPageToken);
      }

      const upstream = await fetch(url.toString(), {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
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
          collectedItems.push(item);
          if (collectedItems.length >= MAX_IMPORT_ITEMS) break;
        }
      }

      nextPageToken =
        collectedItems.length < MAX_IMPORT_ITEMS ? page.nextPageToken : undefined;
    } while (nextPageToken);

    if (collectedItems.length === 0) {
      return NextResponse.json(
        { error: "No photos were found in that Google Photos selection." },
        { status: 400 },
      );
    }

    let session: SessionRecord | null = requestedSessionId
      ? await getSessionRecord(requestedSessionId)
      : null;
    if (!session) {
      session = await createEmptySession();
    }

    const createTimeByAssetId = new Map<string, string>();
    const rawInputs: RawPhotoInput[] = [];

    // Download photos in small batches to avoid saturating connections.
    const CONCURRENCY = 4;
    for (let start = 0; start < collectedItems.length; start += CONCURRENCY) {
      const batch = collectedItems.slice(start, start + CONCURRENCY);
      const settled = await Promise.all(
        batch.map(async (item, offset) => {
          const baseUrl = item.mediaFile?.baseUrl;
          if (!baseUrl) return null;
          const idx = start + offset + 1;
          const { buffer, mimeType } = await downloadPickerPhoto(baseUrl, token);
          const id = `gp-${crypto.randomBytes(5).toString("hex")}`;
          const fileName =
            item.mediaFile?.filename?.trim() || `google-photo-${idx}.jpg`;
          const resolvedMime =
            mimeType || item.mediaFile?.mimeType || "image/jpeg";
          const iso = normalizeIsoTimestamp(item.createTime);
          if (iso) {
            createTimeByAssetId.set(id, iso);
          }
          return {
            id,
            fileName,
            mimeType: resolvedMime,
            buffer,
          } satisfies RawPhotoInput;
        }),
      );

      for (const entry of settled) {
        if (entry) rawInputs.push(entry);
      }
    }

    if (rawInputs.length === 0) {
      return NextResponse.json(
        { error: "Failed to download selected photos from Google Photos." },
        { status: 502 },
      );
    }

    const appended = await appendPhotosToSession(session.sessionId, rawInputs);

    // Backfill capturedAt / dateStamp / timeStamp / monthIndex from Google Photos
    // item.createTime when EXIF inside the Picker JPEG was stripped by Google.
    let didBackfill = false;
    const backfilledPhotos = appended.photos.map((photo) => {
      const fallbackIso = createTimeByAssetId.get(photo.id);
      if (!fallbackIso) return photo;

      const resolvedCapturedAt = photo.capturedAt ?? fallbackIso;
      const resolvedDateStamp =
        photo.dateStamp ?? formatDateStamp(resolvedCapturedAt);
      const resolvedTimeStamp =
        photo.timeStamp ?? formatTimeStamp(resolvedCapturedAt);
      const resolvedMonthIndex =
        photo.monthIndex ?? getMonthIndex(resolvedCapturedAt);

      if (
        resolvedCapturedAt !== photo.capturedAt ||
        resolvedDateStamp !== photo.dateStamp ||
        resolvedTimeStamp !== photo.timeStamp ||
        resolvedMonthIndex !== photo.monthIndex
      ) {
        didBackfill = true;
        return {
          ...photo,
          capturedAt: resolvedCapturedAt,
          dateStamp: resolvedDateStamp,
          timeStamp: resolvedTimeStamp,
          monthIndex: resolvedMonthIndex,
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

    return NextResponse.json({
      sessionId: updatedRecord.sessionId,
      photos: updatedRecord.photos,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to import Google Photos selection.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
