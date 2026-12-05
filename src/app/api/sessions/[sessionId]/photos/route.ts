import { NextResponse } from "next/server";

import {
  ingestPhotoBuffersWithReport,
  type RawPhotoInput,
  type SkippedPhotoItem,
} from "@/lib/ingest";
import {
  getSessionDir,
  getSessionRecord,
  saveSessionRecord,
  type SessionRecord,
} from "@/lib/session-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_SESSION_PHOTOS = 1000;

function isUploadedFile(entry: FormDataEntryValue): entry is File {
  return (
    typeof entry === "object" &&
    entry !== null &&
    typeof (entry as File).arrayBuffer === "function"
  );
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
    const inputs: RawPhotoInput[] = [];
    const skipped: SkippedPhotoItem[] = [];

    for (const entry of rawEntries) {
      if (!isUploadedFile(entry)) continue;
      if (entry.size === 0) {
        skipped.push({
          fileName: entry.name || "empty-file",
          reason: "Empty file (0 bytes)",
        });
        continue;
      }
      const arrayBuffer = await entry.arrayBuffer();
      inputs.push({
        fileName: entry.name || `photo-${inputs.length + 1}.jpg`,
        mimeType: entry.type || "image/jpeg",
        buffer: Buffer.from(arrayBuffer),
      });
    }

    if (inputs.length === 0) {
      return NextResponse.json(
        {
          error:
            "No valid image files were provided. Accepted formats: JPEG, PNG, WebP, AVIF.",
          skipped,
        },
        { status: 400 },
      );
    }

    const existing: SessionRecord = (await getSessionRecord(sessionId)) ?? {
      sessionId,
      isDemo: false,
      photos: [],
      bundle: null,
    };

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
            "No valid images could be decoded. Accepted formats: JPEG, PNG, WebP, AVIF.",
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
      skipped: allSkipped,
      cappedAtMax,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to ingest uploaded photos";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
