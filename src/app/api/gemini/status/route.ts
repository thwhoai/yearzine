import { NextResponse } from "next/server";
import { z } from "zod";

import { isGeminiConfigured, validateGeminiApiKey } from "@/lib/gemini";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const validateSchema = z.object({
  apiKey: z.string(),
});

export function GET() {
  return NextResponse.json({
    configured: isGeminiConfigured(),
  });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = validateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { valid: false, kind: "auth", error: "Missing apiKey in request body." },
      { status: 400 },
    );
  }

  const result = await validateGeminiApiKey(parsed.data.apiKey);
  if (result.valid) {
    return NextResponse.json({ valid: true });
  }

  const status =
    result.kind === "auth"
      ? 401
      : result.kind === "quota"
        ? 429
        : 400;

  return NextResponse.json(
    {
      valid: false,
      kind: result.kind ?? "upstream",
      error: result.error ?? "Gemini key validation failed.",
    },
    { status },
  );
}
