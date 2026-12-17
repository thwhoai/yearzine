import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import { ingestPhotoBuffers, type RawPhotoInput } from "./ingest";
import type { IssueBundle, PhotoAsset } from "./schema";

const SESSIONS_ROOT = "/tmp/yearzine-sessions";
export const DEMO_SESSION_ID = "demo-2026";

declare global {
  var __yearzineSessionCache: Map<string, SessionRecord> | undefined;
}

export interface SessionRecord {
  sessionId: string;
  isDemo: boolean;
  photos: PhotoAsset[];
  bundle: IssueBundle | null;
}

function getMemoryCache(): Map<string, SessionRecord> {
  if (!globalThis.__yearzineSessionCache) {
    globalThis.__yearzineSessionCache = new Map<string, SessionRecord>();
  }
  return globalThis.__yearzineSessionCache;
}

export function getSessionDir(sessionId: string): string {
  const safe = sessionId.replace(/[^a-zA-Z0-9_-]/g, "");
  return path.join(SESSIONS_ROOT, safe);
}

export async function createEmptySession(): Promise<SessionRecord> {
  const sessionId = `yz-${crypto.randomBytes(6).toString("hex")}`;
  const dir = getSessionDir(sessionId);
  await fs.mkdir(dir, { recursive: true });
  const record: SessionRecord = {
    sessionId,
    isDemo: false,
    photos: [],
    bundle: null,
  };
  await saveSessionRecord(record);
  return record;
}

export async function saveSessionRecord(record: SessionRecord): Promise<void> {
  getMemoryCache().set(record.sessionId, record);
  const dir = getSessionDir(record.sessionId);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(
    path.join(dir, "session.json"),
    JSON.stringify(record, null, 2),
  );
}

export async function getSessionRecord(
  sessionId: string,
): Promise<SessionRecord | null> {
  const cached = getMemoryCache().get(sessionId);
  if (cached) return cached;

  try {
    const raw = await fs.readFile(
      path.join(getSessionDir(sessionId), "session.json"),
      "utf-8",
    );
    const parsed = JSON.parse(raw) as SessionRecord;
    getMemoryCache().set(sessionId, parsed);
    return parsed;
  } catch {
    return null;
  }
}

export async function appendPhotosToSession(
  sessionId: string,
  files: RawPhotoInput[],
): Promise<SessionRecord> {
  let existing = await getSessionRecord(sessionId);
  if (!existing) {
    existing = {
      sessionId,
      isDemo: false,
      photos: [],
      bundle: null,
    };
  }
  const newAssets = await ingestPhotoBuffers(
    files,
    sessionId,
    getSessionDir(sessionId),
  );

  // Merge and keep sorted by capturedAt.
  const combined = [...existing.photos, ...newAssets];
  combined.sort((a, b) => {
    if (a.capturedAt && b.capturedAt) {
      return (
        new Date(a.capturedAt).getTime() - new Date(b.capturedAt).getTime()
      );
    }
    if (a.capturedAt) return -1;
    if (b.capturedAt) return 1;
    return a.fileName.localeCompare(b.fileName);
  });

  const updated: SessionRecord = {
    ...existing,
    photos: combined,
  };
  await saveSessionRecord(updated);
  return updated;
}

/**
 * Ensures the bundled 2026 demo archive in public/demo-photos is ingested once
 * into /tmp/yearzine-sessions/demo-2026 and cached for fast subsequent requests.
 */
export async function ensureDemoSession(): Promise<SessionRecord> {
  const demoDir = path.join(process.cwd(), "public", "demo-photos");
  const entries = (await fs.readdir(demoDir))
    .filter((f) => /\.(jpe?g|png)$/i.test(f))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const existing = await getSessionRecord(DEMO_SESSION_ID);
  if (
    existing &&
    entries.length > 0 &&
    existing.photos.length >= entries.length
  ) {
    return existing;
  }

  const photos = await ingestBundledDemoPhotos(entries, getSessionDir(DEMO_SESSION_ID));
  const record: SessionRecord = {
    sessionId: DEMO_SESSION_ID,
    isDemo: true,
    photos,
    bundle: existing?.bundle ?? null,
  };
  await saveSessionRecord(record);
  return record;
}

export async function ingestBundledDemoPhotos(
  entries: string[],
  directory: string,
): Promise<PhotoAsset[]> {
  const demoDir = path.join(process.cwd(), "public", "demo-photos");
  const inputs: RawPhotoInput[] = await Promise.all(
    entries.map(async (fileName) => {
      const buf = await fs.readFile(path.join(demoDir, fileName));
      const baseId = path.parse(fileName).name;
      return {
        id: `demo-${baseId}`,
        fileName,
        mimeType: /\.png$/i.test(fileName) ? "image/png" : "image/jpeg",
        buffer: buf,
        publicUrl: `/demo-photos/${fileName}`,
      };
    }),
  );

  return ingestPhotoBuffers(inputs, DEMO_SESSION_ID, directory);
}

export async function readPhotoFile(
  sessionId: string,
  photoId: string,
  variant: "orig" | "thumb",
): Promise<Buffer | null> {
  const safeId = photoId.replace(/[^a-zA-Z0-9_-]/g, "");
  const sessionDir = getSessionDir(sessionId);

  if (variant === "thumb") {
    try {
      return await fs.readFile(path.join(sessionDir, "thumbs", `${safeId}.jpg`));
    } catch {
      // fall through
    }
  }

  try {
    return await fs.readFile(path.join(sessionDir, "originals", `${safeId}.jpg`));
  } catch {
    // For demo photos, fallback to public/demo-photos if original is stored there
    if (safeId.startsWith("demo-")) {
      const fileNum = safeId.replace("demo-", "");
      try {
        return await fs.readFile(
          path.join(process.cwd(), "public", "demo-photos", `${fileNum}.jpg`),
        );
      } catch {
        return null;
      }
    }
    return null;
  }
}

export async function readThumbnailBase64(
  sessionId: string,
  photoId: string,
): Promise<string | null> {
  const buf = await readPhotoFile(sessionId, photoId, "thumb");
  return buf ? buf.toString("base64") : null;
}

export async function writeCriticScreenshot(
  sessionId: string,
  kind: "before" | "after",
  pngBuffer: Buffer,
): Promise<string> {
  const dir = path.join(getSessionDir(sessionId), "critic");
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, `${kind}.png`), pngBuffer);
  return `/api/sessions/${encodeURIComponent(sessionId)}/critic/${kind}?t=${Date.now()}`;
}

export async function readCriticScreenshot(
  sessionId: string,
  kind: "before" | "after",
): Promise<Buffer | null> {
  try {
    return await fs.readFile(
      path.join(getSessionDir(sessionId), "critic", `${kind}.png`),
    );
  } catch {
    return null;
  }
}

export async function rehydrateSessionForPdf(
  sessionId: string,
  bundle: IssueBundle,
): Promise<void> {
  const existing = await getSessionRecord(sessionId);
  if (existing) {
    await saveSessionRecord({
      ...existing,
      photos: bundle.photos,
      bundle,
    });
    return;
  }

  if (sessionId === DEMO_SESSION_ID) {
    const demo = await ensureDemoSession();
    await saveSessionRecord({
      ...demo,
      bundle,
    });
    return;
  }

  await saveSessionRecord({
    sessionId,
    isDemo: false,
    photos: bundle.photos,
    bundle,
  });
}
