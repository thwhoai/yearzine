import { NextResponse } from "next/server";

import { getDefaultPrintTrim } from "@/lib/env";
import { isGeminiConfigured } from "@/lib/gemini";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({
    ok: true,
    service: "yearzine",
    geminiConfigured: isGeminiConfigured(),
    defaultTrim: getDefaultPrintTrim(),
  });
}
