import { NextRequest, NextResponse } from "next/server";

import { getGoogleClientId } from "@/lib/env";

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

export function GET() {
  const clientId = getGoogleClientId().trim();
  return NextResponse.json({
    configured: Boolean(clientId),
    clientId: clientId || null,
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

  try {
    const upstream = await fetch(PICKER_SESSIONS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        pickingConfig: {
          maxItemCount: "2000",
        },
      }),
      cache: "no-store",
    });

    if (!upstream.ok) {
      const message = await readUpstreamError(upstream);
      return NextResponse.json({ error: message }, { status: upstream.status });
    }

    const data = (await upstream.json()) as {
      id?: string;
      pickerUri?: string;
      pollingConfig?: {
        pollInterval?: string;
        timeoutIn?: string;
      } | null;
      mediaItemsSet?: boolean;
    };

    if (!data.id || !data.pickerUri) {
      return NextResponse.json(
        { error: "Google Photos Picker did not return a valid session." },
        { status: 502 },
      );
    }

    return NextResponse.json({
      id: data.id,
      pickerUri: data.pickerUri,
      pollingConfig: data.pollingConfig ?? null,
      mediaItemsSet: Boolean(data.mediaItemsSet),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to reach Google Photos Picker API.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
