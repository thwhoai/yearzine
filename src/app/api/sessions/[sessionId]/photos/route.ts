import { NextResponse } from "next/server";

import type { RawPhotoInput } from "@/lib/ingest";
import { appendPhotosToSession } from "@/lib/session-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

    for (const entry of rawEntries) {
      if (!isUploadedFile(entry)) continue;
      if (entry.size === 0) continue;
      const arrayBuffer = await entry.arrayBuffer();
      inputs.push({
        fileName: entry.name || `photo-${inputs.length + 1}.jpg`,
        mimeType: entry.type || "image/jpeg",
        buffer: Buffer.from(arrayBuffer),
      });
    }

    if (inputs.length === 0) {
      return NextResponse.json(
        { error: "No image files were provided in 'files'" },
        { status: 400 },
      );
    }

    const updated = await appendPhotosToSession(sessionId, inputs);
    return NextResponse.json({
      sessionId: updated.sessionId,
      photos: updated.photos,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to ingest uploaded photos";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
