import fs from "node:fs";
import path from "node:path";

import { printTrimSchema, type PrintTrim } from "@/lib/schema";

interface CachedEnvFile {
  mtimeMs: number;
  values: Record<string, string>;
}

const fileCache = new Map<string, CachedEnvFile>();

function parseDotEnv(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  const lines = content.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const withoutExport = line.startsWith("export ")
      ? line.slice(7).trim()
      : line;
    const eqIndex = withoutExport.indexOf("=");
    if (eqIndex <= 0) continue;

    const key = withoutExport.slice(0, eqIndex).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;

    let value = withoutExport.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      const quote = value[0];
      value = value.slice(1, -1);
      if (quote === '"') {
        value = value.replace(/\\n/g, "\n").replace(/\\r/g, "\r");
      }
    } else {
      const hashIdx = value.indexOf(" #");
      if (hashIdx !== -1) {
        value = value.slice(0, hashIdx).trim();
      }
    }

    result[key] = value.trim();
  }

  return result;
}

function readCachedEnvFile(filePath: string): Record<string, string> {
  try {
    const stat = fs.statSync(filePath);
    const cached = fileCache.get(filePath);
    if (cached && cached.mtimeMs === stat.mtimeMs) {
      return cached.values;
    }
    const raw = fs.readFileSync(filePath, "utf-8");
    const values = parseDotEnv(raw);
    fileCache.set(filePath, { mtimeMs: stat.mtimeMs, values });
    return values;
  } catch {
    fileCache.delete(filePath);
    return {};
  }
}

/**
 * Reads a server environment variable dynamically from `.env.local` and `.env`
 * (cached by file mtimeMs so edits take effect immediately without restarting
 * Next.js), falling back to runtime `process.env`.
 */
export function getServerEnv(key: string): string {
  const root = process.cwd();
  const envLocal = readCachedEnvFile(path.join(root, ".env.local"));
  const localVal = envLocal[key];
  if (localVal) return localVal;

  const envMain = readCachedEnvFile(path.join(root, ".env"));
  const mainVal = envMain[key];
  if (mainVal) return mainVal;

  return process.env[key]?.trim() ?? "";
}

export function getGeminiApiKey(): string {
  return getServerEnv("GEMINI_API_KEY");
}

export function getGoogleClientId(): string {
  return (
    getServerEnv("GOOGLE_CLIENT_ID") ||
    getServerEnv("NEXT_PUBLIC_GOOGLE_CLIENT_ID")
  );
}

export function getDefaultPrintTrim(): PrintTrim {
  const raw = getServerEnv("PRINT_TRIM_SIZE");
  const parsed = printTrimSchema.safeParse(raw.toLowerCase());
  return parsed.success ? parsed.data : "a5";
}
