import { NextResponse } from "next/server";

import { isGeminiConfigured } from "@/lib/gemini";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({
    configured: isGeminiConfigured(),
  });
}
