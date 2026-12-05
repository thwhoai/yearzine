import { GoogleGenAI } from "@google/genai";

/**
 * Lazy Gemini client + model routing helpers.
 *
 * Two model tiers, both overridable via environment variables:
 * - Flash tier (GEMINI_FLASH_MODEL): fast, cheap model for photo triage.
 *   Defaults to `gemini-4-hydrogen`, the Gemini 4 speed/efficiency tier.
 * - Pro tier (GEMINI_PRO_MODEL): flagship model for editorial writing,
 *   art direction, and critic passes. Defaults to `gemini-4-carbon`,
 *   the strongest Gemini 4 reasoning model.
 */

export const DEFAULT_FLASH_MODEL = "gemini-4-hydrogen";
export const DEFAULT_PRO_MODEL = "gemini-4-carbon";

let cachedClient: GoogleGenAI | null = null;

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

/**
 * Returns the shared Gemini client, creating it on first use so that
 * importing this module never requires GEMINI_API_KEY to be set.
 * Throws only when a caller actually requests the client without a key.
 */
export function getGeminiClient(): GoogleGenAI {
  if (cachedClient) {
    return cachedClient;
  }
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not set. Copy .env.example to .env and add a key from Google AI Studio.",
    );
  }
  cachedClient = new GoogleGenAI({ apiKey });
  return cachedClient;
}

/** Model for high-volume, low-stakes passes (photo triage, tagging). */
export function getFlashModel(): string {
  return process.env.GEMINI_FLASH_MODEL ?? DEFAULT_FLASH_MODEL;
}

/** Model for high-stakes creative passes (editorial, art direction, critic). */
export function getProModel(): string {
  return process.env.GEMINI_PRO_MODEL ?? DEFAULT_PRO_MODEL;
}
