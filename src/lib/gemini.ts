import { GoogleGenAI } from "@google/genai";
import { z } from "zod";

/**
 * Lazy Gemini client + model routing + structured JSON helper.
 *
 * Two model tiers, both overridable via environment variables:
 * - Flash tier (GEMINI_FLASH_MODEL): fast, cheap model for photo triage.
 *   Defaults to `gemini-4-hydrogen`.
 * - Pro tier (GEMINI_PRO_MODEL): flagship model for editorial writing,
 *   art direction, and critic passes. Defaults to `gemini-4-carbon`.
 */

export const DEFAULT_FLASH_MODEL = "gemini-4-hydrogen";
export const DEFAULT_PRO_MODEL = "gemini-4-carbon";

const FALLBACK_MODELS: Record<"flash" | "pro", string[]> = {
  flash: ["gemini-2.5-flash", "gemini-2.0-flash"],
  pro: ["gemini-2.5-pro", "gemini-2.5-flash"],
};

let cachedClient: GoogleGenAI | null = null;

export function isGeminiConfigured(apiKeyOverride?: string): boolean {
  return Boolean((apiKeyOverride ?? process.env.GEMINI_API_KEY)?.trim());
}

export function getGeminiClient(apiKeyOverride?: string): GoogleGenAI {
  const override = apiKeyOverride?.trim();
  if (override) {
    return new GoogleGenAI({ apiKey: override });
  }
  if (cachedClient) {
    return cachedClient;
  }
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not set. Copy .env.example to .env and add a key from Google AI Studio.",
    );
  }
  cachedClient = new GoogleGenAI({ apiKey });
  return cachedClient;
}

export function getFlashModel(): string {
  return process.env.GEMINI_FLASH_MODEL?.trim() || DEFAULT_FLASH_MODEL;
}

export function getProModel(): string {
  return process.env.GEMINI_PRO_MODEL?.trim() || DEFAULT_PRO_MODEL;
}

export type GeminiInlinePart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("```")) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
  }
  return trimmed;
}

export async function callGeminiJson<T>({
  tier,
  systemInstruction,
  parts,
  schema,
  temperature = 0.4,
  timeoutMs = 35000,
  apiKeyOverride,
}: {
  tier: "flash" | "pro";
  systemInstruction: string;
  parts: GeminiInlinePart[];
  schema: z.ZodType<T>;
  temperature?: number;
  timeoutMs?: number;
  apiKeyOverride?: string;
}): Promise<T> {
  const client = getGeminiClient(apiKeyOverride);
  const primaryModel = tier === "flash" ? getFlashModel() : getProModel();
  const candidates = [primaryModel, ...FALLBACK_MODELS[tier]];

  let lastError: unknown = null;

  for (const model of candidates) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      const response = await Promise.race([
        client.models.generateContent({
          model,
          contents: [{ role: "user", parts }],
          config: {
            systemInstruction,
            temperature,
            responseMimeType: "application/json",
          },
        }),
        new Promise<never>((_, reject) => {
          controller.signal.addEventListener("abort", () =>
            reject(new Error(`Gemini timeout after ${timeoutMs}ms (${model})`)),
          );
        }),
      ]).finally(() => clearTimeout(timer));

      const rawText = response.text ?? "";
      const cleaned = stripCodeFences(rawText);
      const parsedJson = JSON.parse(cleaned);
      return schema.parse(parsedJson);
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      // Only retry with fallback model slug if the model name itself was not found / unsupported.
      if (
        msg.includes("404") ||
        msg.toLowerCase().includes("not found") ||
        msg.toLowerCase().includes("unsupported")
      ) {
        continue;
      }
      throw err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("All Gemini model candidates failed");
}
