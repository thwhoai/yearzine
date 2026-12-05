import { NextResponse } from "next/server";

import { readPhotoFile } from "@/lib/session-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ sessionId: string; photoId: string }> },
) {
  try {
    const { sessionId, photoId } = await context.params;
    const { searchParams } = new URL(request.url);
    const variantParam = searchParams.get("variant");
    const variant: "orig" | "thumb" =
      variantParam === "thumb" ? "thumb" : "orig";

    const buffer = await readPhotoFile(sessionId, photoId, variant);
    if (!buffer) {
      return new NextResponse("Photo not found", { status: 404 });
    }

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to read photo";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
