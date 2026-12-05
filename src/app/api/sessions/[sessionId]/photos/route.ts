import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import sharp from "sharp";

import {
  ingestPhotoBuffersWithReport,
  type RawPhotoInput,
  type SkippedPhotoItem,
} from "@/lib/ingest";
import type { GeoPoint, PhotoAsset } from "@/lib/schema";
import {
  getSessionDir,
  getSessionRecord,
  saveSessionRecord,
  type SessionRecord,
} from "@/lib/session-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_SESSION_PHOTOS = 12000;

interface ClientMetaEntry {
  fileName?: string;
  capturedAt?: string | null;
  gps?: GeoPoint | null;
  isIphone?: boolean;
  originalWidth?: number | null;
  originalHeight?: number | null;
}

type RawPhotoInputWithMeta = RawPhotoInput & {
  clientMeta?: ClientMetaEntry;
};

function isUploadedFile(entry: FormDataEntryValue): entry is File {
  return (
    typeof entry === "object" &&
    entry !== null &&
    typeof (entry as File).arrayBuffer === "function"
  );
}

function parseClientMetaField(
  raw: FormDataEntryValue | null,
): {
  byIndex: ClientMetaEntry[];
  byName: Map<string, ClientMetaEntry>;
} {
  const byIndex: ClientMetaEntry[] = [];
  const byName = new Map<string, ClientMetaEntry>();
  if (typeof raw !== "string" || !raw.trim()) {
    return { byIndex, byName };
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (item && typeof item === "object") {
          const entry = item as ClientMetaEntry;
          byIndex.push(entry);
          if (entry.fileName) {
            byName.set(entry.fileName, entry);
          }
        }
      }
    } else if (parsed && typeof parsed === "object") {
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        if (v && typeof v === "object") {
          byName.set(k, v as ClientMetaEntry);
        }
      }
    }
  } catch {
    // Ignore malformed clientMeta JSON cleanly.
  }
  return { byIndex, byName };
}

function parseReplaceMap(
  rawMap: FormDataEntryValue | null,
  singleId: FormDataEntryValue | null,
): { singlePhotoId: string | null; mapByFileName: Map<string, string>; listByIndex: string[] } {
  const mapByFileName = new Map<string, string>();
  const listByIndex: string[] = [];
  const singlePhotoId =
    typeof singleId === "string" && singleId.trim() ? singleId.trim() : null;

  if (typeof rawMap === "string" && rawMap.trim()) {
    try {
      const parsed = JSON.parse(rawMap) as unknown;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === "string" && item.trim()) {
            listByIndex.push(item.trim());
          }
        }
      } else if (parsed && typeof parsed === "object") {
        for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
          if (typeof v === "string" && v.trim()) {
            mapByFileName.set(k, v.trim());
          }
        }
      }
    } catch {
      // Ignore malformed replaceMap JSON.
    }
  }
  return { singlePhotoId, mapByFileName, listByIndex };
}

export async function POST(
  request: Request,
  context: { params: Promise<{ sessionId: string }> },
) {
  try {
    const { sessionId } = await context.params;
    if (!sessionId) {
      return NextResponse.json(
        { error: "Missing sessionId parameter" },
        { status: 400 },
      );
    }

    const formData = await request.formData();
    const rawEntries = formData.getAll("files");
    const { byIndex: metaByIndex, byName: metaByName } = parseClientMetaField(
      formData.get("clientMeta"),
    );
    const { singlePhotoId, mapByFileName, listByIndex } = parseReplaceMap(
      formData.get("replaceMap"),
      formData.get("replacePhotoId"),
    );

    const existing: SessionRecord = (await getSessionRecord(sessionId)) ?? {
      sessionId,
      isDemo: false,
      photos: [],
      bundle: null,
    };

    const isPromotionMode =
      Boolean(singlePhotoId) ||
      mapByFileName.size > 0 ||
      listByIndex.length > 0;

    if (isPromotionMode) {
      const sessionDir = getSessionDir(sessionId);
      const originalsDir = path.join(sessionDir, "originals");
      await fs.mkdir(originalsDir, { recursive: true });

      const photoMap = new Map(existing.photos.map((p) => [p.id, p]));
      const replacedAssets: PhotoAsset[] = [];
      const skipped: SkippedPhotoItem[] = [];

      let fileIdx = 0;
      for (const entry of rawEntries) {
        if (!isUploadedFile(entry)) continue;
        const idx = fileIdx++;
        const fileName = entry.name || `plate-${idx + 1}.jpg`;
        const targetId =
          mapByFileName.get(fileName) ??
          listByIndex[idx] ??
          (idx === 0 ? singlePhotoId : null);

        if (!targetId || !photoMap.has(targetId)) {
          skipped.push({
            fileName,
            reason: `Target photoId '${targetId ?? ""}' not found in session`,
          });
          continue;
        }

        if (entry.size === 0) {
          skipped.push({ fileName, reason: "Empty replacement file" });
          continue;
        }

        try {
          const buf = Buffer.from(await entry.arrayBuffer());
          const safeId = targetId.replace(/[^a-zA-Z0-9_-]/g, "");
          const origPath = path.join(originalsDir, `${safeId}.jpg`);

          if (entry.type === "image/jpeg" || entry.type === "image/jpg") {
            await fs.writeFile(origPath, buf);
          } else {
            await sharp(buf)
              .rotate()
              .jpeg({ quality: 92, mozjpeg: true })
              .toFile(origPath);
          }

          const meta = await sharp(origPath).metadata().catch(() => null);
          const prev = photoMap.get(targetId)!;
          const nextW = meta?.width ?? prev.width;
          const nextH = meta?.height ?? prev.height;
          const nextAr =
            nextW && nextH ? Number((nextW / nextH).toFixed(3)) : prev.aspectRatio;
          const updatedAsset: PhotoAsset = {
            ...prev,
            width: nextW,
            height: nextH,
            aspectRatio: nextAr,
          };
          photoMap.set(targetId, updatedAsset);
          replacedAssets.push(updatedAsset);
        } catch (err) {
          skipped.push({
            fileName,
            reason:
              err instanceof Error
                ? err.message
                : "Failed to promote print plate",
          });
        }
      }

      const updatedPhotos = existing.photos.map(
        (p) => photoMap.get(p.id) ?? p,
      );
      const updatedRecord: SessionRecord = {
        ...existing,
        photos: updatedPhotos,
      };
      await saveSessionRecord(updatedRecord);

      return NextResponse.json({
        sessionId: updatedRecord.sessionId,
        photos: updatedRecord.photos,
        ingestedAssets: replacedAssets,
        skipped,
        cappedAtMax: false,
      });
    }

    const inputs: RawPhotoInputWithMeta[] = [];
    const skipped: SkippedPhotoItem[] = [];

    let fileIdx = 0;
    for (const entry of rawEntries) {
      if (!isUploadedFile(entry)) continue;
      const idx = fileIdx++;
      if (entry.size === 0) {
        skipped.push({
          fileName: entry.name || "empty-file",
          reason: "Empty file (0 bytes)",
        });
        continue;
      }
      const arrayBuffer = await entry.arrayBuffer();
      const fileName = entry.name || `photo-${inputs.length + 1}.jpg`;
      const clientMeta = metaByName.get(fileName) ?? metaByIndex[idx];
      const input: RawPhotoInputWithMeta = {
        fileName,
        mimeType: entry.type || "image/jpeg",
        buffer: Buffer.from(arrayBuffer),
      };
      if (clientMeta) {
        input.clientMeta = clientMeta;
      }
      inputs.push(input);
    }

    if (inputs.length === 0) {
      return NextResponse.json(
        {
          error:
            "No valid image files were provided. Accepted formats: JPEG, PNG, HEIC, WebP, AVIF.",
          skipped,
        },
        { status: 400 },
      );
    }

    const remainingSlots = Math.max(
      0,
      MAX_SESSION_PHOTOS - existing.photos.length,
    );
    const cappedAtMax = inputs.length > remainingSlots;
    const filesToIngest = inputs.slice(0, remainingSlots);

    for (const overflowFile of inputs.slice(remainingSlots)) {
      skipped.push({
        fileName: overflowFile.fileName,
        reason: `Exceeded ${MAX_SESSION_PHOTOS}-photo session limit`,
      });
    }

    const report =
      filesToIngest.length > 0
        ? await ingestPhotoBuffersWithReport(
            filesToIngest,
            sessionId,
            getSessionDir(sessionId),
          )
        : { assets: [], skipped: [] };

    const allSkipped = [...skipped, ...report.skipped];
    const combined = [...existing.photos, ...report.assets];

    combined.sort((a, b) => {
      if (a.capturedAt && b.capturedAt) {
        return (
          new Date(a.capturedAt).getTime() - new Date(b.capturedAt).getTime()
        );
      }
      if (a.capturedAt) return -1;
      if (b.capturedAt) return 1;
      return a.fileName.localeCompare(b.fileName);
    });

    if (combined.length === 0) {
      return NextResponse.json(
        {
          error:
            "No valid images could be decoded. Accepted formats: JPEG, PNG, HEIC, WebP, AVIF.",
          skipped: allSkipped,
        },
        { status: 400 },
      );
    }

    const updated: SessionRecord = {
      ...existing,
      photos: combined,
    };
    await saveSessionRecord(updated);

    return NextResponse.json({
      sessionId: updated.sessionId,
      photos: updated.photos,
      ingestedAssets: report.assets,
      skipped: allSkipped,
      cappedAtMax,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to ingest uploaded photos";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
