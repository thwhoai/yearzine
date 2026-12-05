import { GoogleGenAI } from "@google/genai";
import { z } from "zod";

import { getGeminiApiKey, getServerEnv } from "@/lib/env";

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
  flash: ["gemini-4-hydrogen", "gemini-4-neon", "gemini-4-carbon"],
  pro: ["gemini-4-neon", "gemini-4-carbon", "gemini-4-hydrogen"],
};

const GEMINI_SCHEMA_STRIP_KEYS = new Set([
  "$schema",
  "minItems",
  "maxItems",
  "minLength",
  "maxLength",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "pattern",
  "format",
  "additionalProperties",
]);

function simplifyJsonSchemaForGemini(node: unknown): unknown {
  if (Array.isArray(node)) {
    return node.map(simplifyJsonSchemaForGemini);
  }
  if (node && typeof node === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (GEMINI_SCHEMA_STRIP_KEYS.has(k)) continue;
      out[k] = simplifyJsonSchemaForGemini(v);
    }
    return out;
  }
  return node;
}

export function toGeminiJsonSchema(
  schema: z.ZodTypeAny,
): Record<string, unknown> {
  const jsonSchema = z.toJSONSchema(schema);
  return simplifyJsonSchemaForGemini(jsonSchema) as Record<string, unknown>;
}

export type GeminiErrorKind = "auth" | "quota" | "timeout" | "upstream";

export class GeminiApiError extends Error {
  readonly kind: GeminiErrorKind;
  readonly status?: number;

  constructor(message: string, kind: GeminiErrorKind, status?: number) {
    super(message);
    this.name = "GeminiApiError";
    this.kind = kind;
    this.status = status;
  }
}

let cachedClient: GoogleGenAI | null = null;
let cachedClientKey = "";

export function isGeminiConfigured(apiKeyOverride?: string): boolean {
  return Boolean((apiKeyOverride ?? getGeminiApiKey()).trim());
}

export function getGeminiClient(apiKeyOverride?: string): GoogleGenAI {
  const override = apiKeyOverride?.trim();
  if (override) {
    return new GoogleGenAI({ apiKey: override });
  }
  const apiKey = getGeminiApiKey().trim();
  if (!apiKey) {
    throw new GeminiApiError(
      "GEMINI_API_KEY is not configured in .env on the server.",
      "auth",
      401,
    );
  }
  if (cachedClient && cachedClientKey === apiKey) {
    return cachedClient;
  }
  cachedClient = new GoogleGenAI({ apiKey });
  cachedClientKey = apiKey;
  return cachedClient;
}

export function getFlashModel(): string {
  return getServerEnv("GEMINI_FLASH_MODEL") || DEFAULT_FLASH_MODEL;
}

export function getProModel(): string {
  return getServerEnv("GEMINI_PRO_MODEL") || DEFAULT_PRO_MODEL;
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

function extractStatus(err: unknown): number | undefined {
  if (typeof err === "object" && err !== null) {
    const rec = err as Record<string, unknown>;
    if (typeof rec.status === "number") return rec.status;
    if (typeof rec.code === "number") return rec.code;
  }
  const msg = err instanceof Error ? err.message : String(err);
  const match = msg.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  return match ? Number(match[1]) : undefined;
}

export function classifyGeminiError(err: unknown): GeminiApiError {
  if (err instanceof GeminiApiError) return err;

  if (
    err instanceof z.ZodError ||
    (typeof err === "object" &&
      err !== null &&
      (err as { name?: string }).name === "ZodError")
  ) {
    return new GeminiApiError(
      "Gemini returned an incomplete structured response; fell back cleanly where needed.",
      "upstream",
    );
  }

  const status = extractStatus(err);
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();

  if (
    status === 401 ||
    status === 403 ||
    lower.includes("api_key_invalid") ||
    lower.includes("api key not valid") ||
    lower.includes("permission_denied") ||
    lower.includes("unauthenticated") ||
    (status === 400 && lower.includes("api key"))
  ) {
    return new GeminiApiError(
      "Gemini API key was rejected (invalid or missing Generative Language API permission).",
      "auth",
      status ?? 401,
    );
  }

  if (
    status === 429 ||
    lower.includes("resource_exhausted") ||
    lower.includes("quota") ||
    lower.includes("rate limit")
  ) {
    return new GeminiApiError(
      "Gemini API quota or rate limit exceeded. Wait briefly or switch keys.",
      "quota",
      429,
    );
  }

  if (lower.includes("timeout") || lower.includes("aborted")) {
    return new GeminiApiError(msg, "timeout", 504);
  }

  return new GeminiApiError(msg, "upstream", status);
}

function isModelNotFoundError(err: unknown): boolean {
  const status = extractStatus(err);
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  return (
    status === 404 ||
    lower.includes("not found") ||
    lower.includes("is not supported for generatecontent")
  );
}

export async function validateGeminiApiKey(apiKey: string): Promise<{
  valid: boolean;
  error?: string;
  kind?: GeminiErrorKind;
}> {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    return {
      valid: false,
      kind: "auth",
      error: "Enter a Gemini API key first.",
    };
  }

  const client = new GoogleGenAI({ apiKey: trimmed });
  const candidates = Array.from(
    new Set([getFlashModel(), ...FALLBACK_MODELS.flash]),
  );

  for (const model of candidates) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);

      await Promise.race([
        client.models.generateContent({
          model,
          contents: [{ role: "user", parts: [{ text: "Reply {}" }] }],
          config: {
            maxOutputTokens: 128,
            temperature: 0,
            responseMimeType: "application/json",
          },
        }),
        new Promise<never>((_, reject) => {
          controller.signal.addEventListener("abort", () =>
            reject(new GeminiApiError("Gemini key validation timed out.", "timeout", 504)),
          );
        }),
      ]).finally(() => clearTimeout(timer));

      return { valid: true };
    } catch (err) {
      const classified = classifyGeminiError(err);
      if (
        classified.kind === "auth" ||
        classified.kind === "quota" ||
        classified.status === 400
      ) {
        return {
          valid: false,
          kind: classified.kind,
          error: classified.message,
        };
      }
      if (isModelNotFoundError(err)) {
        continue;
      }
      return {
        valid: false,
        kind: classified.kind,
        error: classified.message,
      };
    }
  }

  return {
    valid: false,
    kind: "upstream",
    error: "No Gemini model responded to key validation.",
  };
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
  const candidates = Array.from(
    new Set([primaryModel, ...FALLBACK_MODELS[tier]]),
  );
  const responseJsonSchema = toGeminiJsonSchema(schema);

  let lastError: GeminiApiError | null = null;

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
            responseJsonSchema,
          },
        }),
        new Promise<never>((_, reject) => {
          controller.signal.addEventListener("abort", () =>
            reject(
              new GeminiApiError(
                `Gemini timeout after ${timeoutMs}ms (${model})`,
                "timeout",
                504,
              ),
            ),
          );
        }),
      ]).finally(() => clearTimeout(timer));

      const rawText = response.text ?? "";
      const cleaned = stripCodeFences(rawText);
      const parsedJson = JSON.parse(cleaned);
      return schema.parse(parsedJson);
    } catch (err) {
      const classified = classifyGeminiError(err);
      lastError = classified;

      // Never retry fallback models on auth, quota, or 400 bad-request errors.
      if (
        classified.kind === "auth" ||
        classified.kind === "quota" ||
        classified.status === 400
      ) {
        throw classified;
      }

      if (isModelNotFoundError(err)) {
        continue;
      }
      throw classified;
    }
  }

  throw (
    lastError ??
    new GeminiApiError("All Gemini model candidates failed", "upstream")
  );
}
