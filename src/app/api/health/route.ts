import { NextResponse } from "next/server";

export const runtime = "nodejs";
// Read GEMINI_API_KEY at request time, never at build time.
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({
    ok: true,
    service: "yearzine",
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
  });
}
