import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PICKER_SESSIONS_URL = "https://photospicker.googleapis.com/v1/sessions";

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

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ pickerId: string }> },
) {
  const token = extractBearerToken(request);
  if (!token) {
    return NextResponse.json(
      { error: "Missing Authorization Bearer access token." },
      { status: 401 },
    );
  }

  const { pickerId } = await context.params;
  if (!pickerId || !pickerId.trim()) {
    return NextResponse.json(
      { error: "Missing pickerId route parameter." },
      { status: 400 },
    );
  }

  try {
    const upstream = await fetch(
      `${PICKER_SESSIONS_URL}/${encodeURIComponent(pickerId)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
      },
    );

    if (!upstream.ok) {
      const message = await readUpstreamError(upstream);
      return NextResponse.json({ error: message }, { status: upstream.status });
    }

    const data = (await upstream.json()) as {
      id?: string;
      pickerUri?: string;
      mediaItemsSet?: boolean;
    };

    return NextResponse.json({
      id: data.id ?? pickerId,
      pickerUri: data.pickerUri ?? "",
      mediaItemsSet: Boolean(data.mediaItemsSet),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to poll Google Photos Picker session.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
