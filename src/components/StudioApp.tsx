"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { EditorialDecisionsDrawer } from "@/components/EditorialDecisionsDrawer";
import {
  FlatPlanWall,
  formatSpreadFolio,
  getSpreadLabel,
} from "@/components/FlatPlanWall";
import { GooglePhotosPickerModal } from "@/components/GooglePhotosPickerModal";
import { SpreadRenderer } from "@/components/templates/SpreadRenderer";
import type { SpreadUpdatePatch } from "@/components/templates/types";
import {
  encodeResizedJpegFile,
  runBrowserArchivePrepass,
} from "@/lib/client-prepass";
import {
  formatPrintTrim,
  type DensityPreset,
  type IssueBundle,
  type PhotoAsset,
  type PipelineStage,
  type PipelineStreamEvent,
  type PrintTrim,
} from "@/lib/schema";

const CONTACT_SHEET_FRAMES = [
  { src: "/demo-photos/01.jpg", date: "08 Jan", city: "Singapore" },
  { src: "/demo-photos/04.jpg", date: "06 Feb", city: "Penang" },
  { src: "/demo-photos/05.jpg", date: "07 Feb", city: "Penang" },
  { src: "/demo-photos/11.jpg", date: "10 Apr", city: "Tokyo" },
  { src: "/demo-photos/12.jpg", date: "11 Apr", city: "Tokyo" },
  { src: "/demo-photos/15.jpg", date: "03 May", city: "Kyoto" },
  { src: "/demo-photos/22.jpg", date: "11 Jul", city: "Penang" },
  { src: "/demo-photos/26.jpg", date: "14 Aug", city: "Singapore" },
  { src: "/demo-photos/32.jpg", date: "02 Oct", city: "Penang" },
  { src: "/demo-photos/34.jpg", date: "08 Nov", city: "Taipei" },
] as const;

const MAX_LOCAL_PHOTOS = 12000;
const PREPASS_THRESHOLD = 250;
const PREPASS_UPLOAD_BATCH = 40;
const UPLOAD_BATCH_SIZE = 10;
const UPLOAD_CONCURRENCY = 3;
const ACTIVE_SESSION_STORAGE_KEY = "yearzine_active_session_id";
const ACTIVE_SPREAD_STORAGE_KEY = "yearzine_active_spread_index";

const DENSITY_OPTIONS: { value: DensityPreset; label: string }[] = [
  { value: "loud", label: "Loud" },
  { value: "editorial", label: "Editorial" },
  { value: "quiet", label: "Quiet" },
];

const TRIM_OPTIONS: { value: PrintTrim; label: string }[] = [
  { value: "a5", label: "A5" },
  { value: "a4", label: "A4" },
];

type ActiveStageKey = Exclude<PipelineStage, "complete">;

const PIPELINE_STAGES: { key: ActiveStageKey; label: string }[] = [
  { key: "curating", label: "Curating archive" },
  { key: "stories", label: "Editing stories" },
  { key: "art_direction", label: "Art-directing spreads" },
  { key: "critic", label: "Critic review" },
];

type StageStateMap = Record<
  ActiveStageKey,
  { status: "idle" | "started" | "done"; summary: string }
>;

function createIdleStages(): StageStateMap {
  return {
    curating: { status: "idle", summary: "" },
    stories: { status: "idle", summary: "" },
    art_direction: { status: "idle", summary: "" },
    critic: { status: "idle", summary: "" },
  };
}

type FolderInputProps = React.InputHTMLAttributes<HTMLInputElement> & {
  webkitdirectory?: string;
  directory?: string;
};

function isImageFile(file: File): boolean {
  if (file.type.startsWith("image/")) return true;
  return /\.(jpe?g|png|webp|heic|heif|avif)$/i.test(file.name);
}

function saveActiveSessionMeta(sessionId: string | null, spreadIdx = 0) {
  if (typeof window === "undefined") return;
  try {
    if (sessionId) {
      window.sessionStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, sessionId);
      window.sessionStorage.setItem(
        ACTIVE_SPREAD_STORAGE_KEY,
        String(spreadIdx)
      );
    } else {
      window.sessionStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
      window.sessionStorage.removeItem(ACTIVE_SPREAD_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * Main Yearzine studio: Intake Desk (demo archive, local camera roll up to 1,000,
 * Google Photos up to 1,000), 4-stage NDJSON curation progress with cancel,
 * server-persisted inline editing + trim, Editorial Decisions drawer, and
 * 300-DPI full-bleed PDF export.
 */
export function StudioApp() {
  const [bundle, setBundle] = useState<IssueBundle | null>(null);
  const [viewMode, setViewMode] = useState<"book" | "flatplan">("book");
  const [activeSpreadIndex, setActiveSpreadIndex] = useState(0);
  const [density, setDensity] = useState<DensityPreset>("editorial");
  const [pendingDensity, setPendingDensity] = useState<DensityPreset | null>(
    null
  );
  const [trim, setTrim] = useState<PrintTrim>("a5");
  const [hasUserEdits, setHasUserEdits] = useState(false);

  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [pdfBusyMessage, setPdfBusyMessage] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<{
    uploaded: number;
    total: number;
  } | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [pipelineStages, setPipelineStages] = useState<StageStateMap | null>(
    null
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pdfErrorMessage, setPdfErrorMessage] = useState<string | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [googleModalOpen, setGoogleModalOpen] = useState(false);
  const [decisionsOpen, setDecisionsOpen] = useState(false);
  const [serverGeminiConfigured, setServerGeminiConfigured] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const pipelineAbortRef = useRef<AbortController | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const [retryTarget, setRetryTarget] = useState<
    | { kind: "demo" }
    | {
        kind: "generate";
        sessionId: string;
        density: DensityPreset;
        trim: PrintTrim;
      }
    | null
  >(null);

  const isBusy = Boolean(busyMessage) || Boolean(pdfBusyMessage);

  // Restore server-persisted session bundle (and inline edits) on reload + check Gemini status.
  useEffect(() => {
    let cancelled = false;

    try {
      window.localStorage.removeItem("yearzine_gemini_api_key");
    } catch {
      // ignore storage errors
    }

    fetch("/api/gemini/status")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { configured?: boolean } | null) => {
        if (cancelled) return;
        if (data) setServerGeminiConfigured(Boolean(data.configured));
      })
      .catch(() => {
        // ignore status check errors
      });

    let savedSessionId = "";
    let savedSpreadIdx = 0;
    try {
      savedSessionId =
        window.sessionStorage.getItem(ACTIVE_SESSION_STORAGE_KEY) ?? "";
      const rawIdx = window.sessionStorage.getItem(ACTIVE_SPREAD_STORAGE_KEY);
      if (rawIdx) savedSpreadIdx = Math.max(0, Number.parseInt(rawIdx, 10) || 0);
    } catch {
      savedSessionId = "";
    }

    if (savedSessionId) {
      fetch(`/api/sessions/${encodeURIComponent(savedSessionId)}/bundle`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((restored: IssueBundle | null) => {
          if (cancelled) return;
          if (restored?.issuePlan) {
            setBundle(restored);
            setDensity(restored.issuePlan.density);
            setTrim(restored.issuePlan.trim);
            setActiveSpreadIndex(
              Math.min(
                savedSpreadIdx,
                Math.max(0, restored.issuePlan.spreads.length - 1)
              )
            );
          } else {
            saveActiveSessionMeta(null);
          }
        })
        .catch(() => {
          if (!cancelled) saveActiveSessionMeta(null);
        });
    }

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (bundle) {
      saveActiveSessionMeta(bundle.sessionId, activeSpreadIndex);
    }
  }, [bundle, activeSpreadIndex]);

  const photosById = useMemo<Record<string, PhotoAsset>>(() => {
    if (!bundle) return {};
    const map: Record<string, PhotoAsset> = {};
    for (const photo of bundle.photos) {
      map[photo.id] = photo;
    }
    return map;
  }, [bundle]);

  const generateIssueForSession = useCallback(
    async (
      sessionId: string,
      nextDensity: DensityPreset,
      nextTrim: PrintTrim,
      extraCounts?: {
        rawArchiveCount?: number;
        clientPrepassCutCount?: number;
      }
    ): Promise<IssueBundle> => {
      pipelineAbortRef.current?.abort();
      const controller = new AbortController();
      pipelineAbortRef.current = controller;

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Accept: "application/x-ndjson",
      };

      setPipelineStages(createIdleStages());

      const res = await fetch("/api/issues/generate?stream=1", {
        method: "POST",
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          sessionId,
          density: nextDensity,
          trim: nextTrim,
          ...(extraCounts?.rawArchiveCount !== undefined
            ? { rawArchiveCount: extraCounts.rawArchiveCount }
            : {}),
          ...(extraCounts?.clientPrepassCutCount !== undefined
            ? { clientPrepassCutCount: extraCounts.clientPrepassCutCount }
            : {}),
        }),
      });

      if (!res.ok) {
        const payload = (await res.json().catch(() => null)) as {
          error?: string;
          message?: string;
        } | null;
        throw new Error(
          payload?.error ||
            payload?.message ||
            `Failed to generate issue (${res.status})`
        );
      }

      const contentType = res.headers.get("content-type") ?? "";
      if (!contentType.includes("ndjson") || !res.body) {
        return (await res.json()) as IssueBundle;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let completedBundle: IssueBundle | null = null;

      const processLine = (line: string) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        const event = JSON.parse(trimmed) as PipelineStreamEvent;
        if (event.type === "stage") {
          setPipelineStages((prev) => {
            const base = prev ?? createIdleStages();
            return {
              ...base,
              [event.stage]: {
                status: event.status,
                summary: event.summary,
              },
            };
          });
          setBusyMessage(event.summary);
        } else if (event.type === "complete") {
          completedBundle = event.bundle;
        } else if (event.type === "error") {
          throw new Error(event.message);
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          processLine(line);
        }
      }

      buffer += decoder.decode();
      if (buffer.trim()) {
        processLine(buffer);
      }

      if (!completedBundle) {
        throw new Error("Issue stream ended without a completed bundle.");
      }

      return completedBundle;
    },
    []
  );

  const handleRecurateForSession = useCallback(
    async (
      sessionId: string,
      overrideDensity?: DensityPreset,
      overrideTrim?: PrintTrim
    ) => {
      const targetDensity = overrideDensity ?? density;
      const targetTrim = overrideTrim ?? trim;
      setRetryTarget({
        kind: "generate",
        sessionId,
        density: targetDensity,
        trim: targetTrim,
      });
      setErrorMessage(null);
      setPdfErrorMessage(null);
      setBusyMessage("Re-curating archive...");
      try {
        fetch("/api/gemini/status")
          .then((res) => (res.ok ? res.json() : null))
          .then((data: { configured?: boolean } | null) => {
            if (data) setServerGeminiConfigured(Boolean(data.configured));
          })
          .catch(() => {
            // ignore status refresh failure
          });
        const generated = await generateIssueForSession(
          sessionId,
          targetDensity,
          targetTrim
        );
        setBundle(generated);
        setDensity(generated.issuePlan.density);
        setTrim(generated.issuePlan.trim);
        setHasUserEdits(false);
        setActiveSpreadIndex((prev) =>
          Math.min(prev, Math.max(0, generated.issuePlan.spreads.length - 1))
        );
        saveActiveSessionMeta(generated.sessionId, 0);
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") {
          setErrorMessage(
            err instanceof Error ? err.message : "Could not re-curate archive."
          );
        }
      } finally {
        pipelineAbortRef.current = null;
        setPendingDensity(null);
        setBusyMessage(null);
        setPipelineStages(null);
      }
    },
    [density, generateIssueForSession, trim]
  );

  const handleGenerateDemo = useCallback(async () => {
    setRetryTarget({ kind: "demo" });
    setErrorMessage(null);
    setPdfErrorMessage(null);
    setUploadNotice(null);
    setBusyMessage("Initializing 2026 Demo Issue (100 photos)...");
    try {
      const initRes = await fetch("/api/demo/init", { method: "POST" });
      if (!initRes.ok) {
        throw new Error(`Could not initialize demo archive (${initRes.status})`);
      }
      const { sessionId } = (await initRes.json()) as { sessionId: string };
      const generated = await generateIssueForSession(sessionId, density, trim);
      setBundle(generated);
      setDensity(generated.issuePlan.density);
      setTrim(generated.issuePlan.trim);
      setHasUserEdits(false);
      setActiveSpreadIndex(0);
      setViewMode("book");
      saveActiveSessionMeta(generated.sessionId, 0);
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") {
        setErrorMessage(
          err instanceof Error ? err.message : "Could not load demo issue."
        );
      }
    } finally {
      pipelineAbortRef.current = null;
      setBusyMessage(null);
      setPipelineStages(null);
    }
  }, [density, generateIssueForSession, trim]);

  const handleUploadFiles = useCallback(
    async (fileList: FileList | File[]) => {
      if (isBusy) return;
      const allFiles = Array.from(fileList);
      const allImages = allFiles.filter(isImageFile);
      const nonImageSkipped = allFiles.length - allImages.length;

      if (allImages.length === 0) {
        setErrorMessage(
          "No supported image files found. Accepted formats: JPEG, PNG, WebP, AVIF."
        );
        return;
      }

      const cappedLocally = allImages.length > MAX_LOCAL_PHOTOS;
      const imageFiles = allImages.slice(0, MAX_LOCAL_PHOTOS);

      uploadAbortRef.current?.abort();
      const controller = new AbortController();
      uploadAbortRef.current = controller;

      setErrorMessage(null);
      setUploadNotice(null);

      let serverSkippedCount = 0;
      let serverCapped = false;

      try {
        const sessionRes = await fetch("/api/sessions", {
          method: "POST",
          signal: controller.signal,
        });
        if (!sessionRes.ok) {
          throw new Error(
            `Could not create upload session (${sessionRes.status})`
          );
        }
        const { sessionId } = (await sessionRes.json()) as { sessionId: string };

        if (imageFiles.length > PREPASS_THRESHOLD) {
          setUploadProgress({ uploaded: 0, total: imageFiles.length });
          setBusyMessage(
            `Pre-screening 0 / ${imageFiles.length.toLocaleString()} local frames on device…`
          );

          const prepass = await runBrowserArchivePrepass(
            imageFiles,
            (phase, current, total) => {
              setUploadProgress({ uploaded: current, total });
              setBusyMessage(
                phase === "screening"
                  ? `Pre-screening ${current.toLocaleString()} / ${total.toLocaleString()} local frames on device…`
                  : `Encoding ${current} / ${total} sharpest candidates…`
              );
            },
            controller.signal
          );

          if (prepass.candidates.length === 0) {
            throw new Error(
              "All frames were filtered during pre-screening (screenshots, dark frames, or duplicates)."
            );
          }

          setUploadProgress({
            uploaded: 0,
            total: prepass.candidates.length,
          });
          setBusyMessage(
            `Uploading 0 / ${prepass.candidates.length} sharpest candidates…`
          );

          const candidateBatches: typeof prepass.candidates[] = [];
          for (
            let i = 0;
            i < prepass.candidates.length;
            i += PREPASS_UPLOAD_BATCH
          ) {
            candidateBatches.push(
              prepass.candidates.slice(i, i + PREPASS_UPLOAD_BATCH)
            );
          }

          let nextBatchIdx = 0;
          let uploadedCount = 0;
          const photoIdByTempKey = new Map<string, string>();

          const prepassWorker = async () => {
            while (true) {
              if (controller.signal.aborted) return;
              const myIdx = nextBatchIdx++;
              if (myIdx >= candidateBatches.length) return;
              const batch = candidateBatches[myIdx];

              const formData = new FormData();
              formData.append(
                "clientMeta",
                JSON.stringify(batch.map((c) => c.clientMeta))
              );
              for (const item of batch) {
                formData.append("files", item.uploadFile);
              }

              const uploadRes = await fetch(
                `/api/sessions/${encodeURIComponent(sessionId)}/photos`,
                {
                  method: "POST",
                  body: formData,
                  signal: controller.signal,
                }
              );
              const uploadPayload = (await uploadRes.json().catch(() => null)) as {
                error?: string;
                ingestedAssets?: PhotoAsset[];
                skipped?: { fileName: string; reason: string }[];
                cappedAtMax?: boolean;
              } | null;

              if (!uploadRes.ok) {
                throw new Error(
                  uploadPayload?.error ||
                    `Candidate batch upload failed (${uploadRes.status})`
                );
              }

              for (const asset of uploadPayload?.ingestedAssets ?? []) {
                photoIdByTempKey.set(asset.fileName, asset.id);
              }
              if (uploadPayload?.skipped?.length) {
                serverSkippedCount += uploadPayload.skipped.length;
              }
              if (uploadPayload?.cappedAtMax) {
                serverCapped = true;
              }

              uploadedCount += batch.length;
              setBusyMessage(
                `Uploading ${uploadedCount} / ${prepass.candidates.length} sharpest candidates…`
              );
              setUploadProgress({
                uploaded: uploadedCount,
                total: prepass.candidates.length,
              });
            }
          };

          await Promise.all(
            Array.from(
              { length: Math.min(UPLOAD_CONCURRENCY, candidateBatches.length) },
              () => prepassWorker()
            )
          );

          if (controller.signal.aborted) return;

          setUploadProgress(null);
          setBusyMessage("Curating sharpest candidates into spreads…");
          setRetryTarget({ kind: "generate", sessionId, density, trim });
          const generated = await generateIssueForSession(
            sessionId,
            density,
            trim,
            {
              rawArchiveCount: prepass.rawCount,
              clientPrepassCutCount: prepass.prepassCutCount,
            }
          );

          // Stage B: Selective high-res promotion (1800px print JPEGs) ONLY for placed spread plates
          const placedIds = Array.from(
            new Set(generated.issuePlan.spreads.flatMap((s) => s.photoIds))
          );
          const photoAssetById = new Map(
            generated.photos.map((p) => [p.id, p])
          );
          const promoteQueue: {
            photoId: string;
            fileName: string;
            originalFile: File;
          }[] = [];

          for (const pid of placedIds) {
            const asset = photoAssetById.get(pid);
            const orig = asset
              ? prepass.originalFileByTempKey.get(asset.fileName)
              : undefined;
            if (asset && orig) {
              promoteQueue.push({
                photoId: pid,
                fileName: asset.fileName,
                originalFile: orig,
              });
            }
          }

          let finalBundle = generated;
          if (promoteQueue.length > 0 && !controller.signal.aborted) {
            setUploadProgress({ uploaded: 0, total: promoteQueue.length });
            setBusyMessage(
              `Promoting ${promoteQueue.length} print plates to 1800px…`
            );

            let promotedCount = 0;
            const PROMOTE_BATCH = 10;
            const promotedAssetMap = new Map<string, PhotoAsset>();

            for (let i = 0; i < promoteQueue.length; i += PROMOTE_BATCH) {
              if (controller.signal.aborted) break;
              const slice = promoteQueue.slice(i, i + PROMOTE_BATCH);
              const encodedFiles = await Promise.all(
                slice.map((item) =>
                  encodeResizedJpegFile(
                    item.originalFile,
                    item.fileName,
                    1800,
                    0.9
                  )
                )
              );

              const replaceMap: Record<string, string> = {};
              const promoteForm = new FormData();
              for (let j = 0; j < slice.length; j++) {
                replaceMap[encodedFiles[j].name] = slice[j].photoId;
                promoteForm.append("files", encodedFiles[j]);
              }
              promoteForm.append("replaceMap", JSON.stringify(replaceMap));

              const promoteRes = await fetch(
                `/api/sessions/${encodeURIComponent(sessionId)}/photos`,
                {
                  method: "POST",
                  body: promoteForm,
                  signal: controller.signal,
                }
              );

              if (promoteRes.ok) {
                const promoteJson = (await promoteRes
                  .json()
                  .catch(() => null)) as {
                  ingestedAssets?: PhotoAsset[];
                } | null;
                for (const asset of promoteJson?.ingestedAssets ?? []) {
                  const sep = asset.url.includes("?") ? "&" : "?";
                  promotedAssetMap.set(asset.id, {
                    ...asset,
                    url: `${asset.url}${sep}hi=${Date.now()}`,
                  });
                }
              }

              promotedCount += slice.length;
              setUploadProgress({
                uploaded: promotedCount,
                total: promoteQueue.length,
              });
              setBusyMessage(
                `Promoting ${promotedCount} / ${promoteQueue.length} print plates to 1800px…`
              );
            }

            if (promotedAssetMap.size > 0) {
              finalBundle = {
                ...generated,
                photos: generated.photos.map(
                  (p) => promotedAssetMap.get(p.id) ?? p
                ),
              };
            }
          }

          setUploadNotice(
            `Pre-screened ${prepass.rawCount.toLocaleString()} frames on device -> uploaded ${prepass.candidates.length} candidates -> promoted ${promoteQueue.length} print plates.`
          );
          setBundle(finalBundle);
          setDensity(finalBundle.issuePlan.density);
          setTrim(finalBundle.issuePlan.trim);
          setHasUserEdits(false);
          setActiveSpreadIndex(0);
          setViewMode("book");
          saveActiveSessionMeta(finalBundle.sessionId, 0);
          return;
        }

        setUploadProgress({ uploaded: 0, total: imageFiles.length });
        setBusyMessage(`Creating session for ${imageFiles.length} photos...`);

        const batches: File[][] = [];
        for (let i = 0; i < imageFiles.length; i += UPLOAD_BATCH_SIZE) {
          batches.push(imageFiles.slice(i, i + UPLOAD_BATCH_SIZE));
        }

        let nextBatchIdx = 0;
        let uploadedCount = 0;

        const uploadWorker = async () => {
          while (true) {
            if (controller.signal.aborted) return;
            const myIdx = nextBatchIdx++;
            if (myIdx >= batches.length) return;
            const batch = batches[myIdx];

            const formData = new FormData();
            for (const file of batch) {
              formData.append("files", file);
            }

            const uploadRes = await fetch(
              `/api/sessions/${encodeURIComponent(sessionId)}/photos`,
              {
                method: "POST",
                body: formData,
                signal: controller.signal,
              }
            );

            const uploadPayload = (await uploadRes.json().catch(() => null)) as {
              error?: string;
              skipped?: { fileName: string; reason: string }[];
              cappedAtMax?: boolean;
            } | null;

            if (!uploadRes.ok) {
              throw new Error(
                uploadPayload?.error ||
                  `Photo batch upload failed (${uploadRes.status})`
              );
            }

            if (uploadPayload?.skipped?.length) {
              serverSkippedCount += uploadPayload.skipped.length;
            }
            if (uploadPayload?.cappedAtMax) {
              serverCapped = true;
            }

            uploadedCount += batch.length;
            setBusyMessage(
              `Uploaded ${uploadedCount} / ${imageFiles.length} frames...`
            );
            setUploadProgress({
              uploaded: uploadedCount,
              total: imageFiles.length,
            });
          }
        };

        const workers = Array.from(
          { length: Math.min(UPLOAD_CONCURRENCY, batches.length) },
          () => uploadWorker()
        );
        await Promise.all(workers);

        if (controller.signal.aborted) return;

        const notices: string[] = [];
        if (nonImageSkipped > 0) {
          notices.push(`${nonImageSkipped} non-image file(s) ignored`);
        }
        if (serverSkippedCount > 0) {
          notices.push(`${serverSkippedCount} unreadable image(s) skipped`);
        }
        if (cappedLocally || serverCapped) {
          notices.push(`capped at ${MAX_LOCAL_PHOTOS} photos`);
        }
        if (notices.length > 0) {
          setUploadNotice(`Upload summary: ${notices.join(" · ")}.`);
        }

        setUploadProgress(null);
        setBusyMessage("Starting editorial pipeline...");
        setRetryTarget({ kind: "generate", sessionId, density, trim });
        const generated = await generateIssueForSession(sessionId, density, trim);
        setBundle(generated);
        setDensity(generated.issuePlan.density);
        setTrim(generated.issuePlan.trim);
        setHasUserEdits(false);
        setActiveSpreadIndex(0);
        setViewMode("book");
        saveActiveSessionMeta(generated.sessionId, 0);
      } catch (err) {
        if ((err as Error)?.name === "AbortError") {
          setUploadNotice("Local upload cancelled.");
        } else {
          setErrorMessage(err instanceof Error ? err.message : "Upload failed.");
        }
      } finally {
        uploadAbortRef.current = null;
        pipelineAbortRef.current = null;
        setUploadProgress(null);
        setBusyMessage(null);
        setPipelineStages(null);
      }
    },
    [density, generateIssueForSession, isBusy, trim]
  );

  const handleGoogleImported = useCallback(
    async (sessionId: string) => {
      setGoogleModalOpen(false);
      await handleRecurateForSession(sessionId);
    },
    [handleRecurateForSession]
  );

  const confirmDiscardEditsIfNeeded = useCallback((): boolean => {
    if (!hasUserEdits) return true;
    return window.confirm(
      "You have inline text edits in this issue. Discard them and continue?"
    );
  }, [hasUserEdits]);

  const handleRecurate = useCallback(
    async (skipConfirm = false) => {
      if (!bundle || isBusy) return;
      if (!skipConfirm && !confirmDiscardEditsIfNeeded()) return;
      await handleRecurateForSession(bundle.sessionId);
    },
    [bundle, confirmDiscardEditsIfNeeded, handleRecurateForSession, isBusy]
  );

  const handleChangeDensity = useCallback(
    async (nextDensity: DensityPreset) => {
      if (isBusy) return;
      if (bundle && nextDensity === bundle.issuePlan.density) return;
      if (bundle && !confirmDiscardEditsIfNeeded()) return;

      setDensity(nextDensity);
      if (!bundle) return;

      setPendingDensity(nextDensity);
      await handleRecurateForSession(bundle.sessionId, nextDensity, trim);
    },
    [bundle, confirmDiscardEditsIfNeeded, handleRecurateForSession, isBusy, trim]
  );

  const handleRetryLast = useCallback(() => {
    if (!retryTarget) return;
    if (retryTarget.kind === "demo") {
      void handleGenerateDemo();
    } else {
      void handleRecurateForSession(
        retryTarget.sessionId,
        retryTarget.density,
        retryTarget.trim
      );
    }
  }, [handleGenerateDemo, handleRecurateForSession, retryTarget]);

  const persistBundlePatch = useCallback(
    async (
      sessionId: string,
      payload: {
        issuePlan?: IssueBundle["issuePlan"];
        spreadId?: string;
        patch?: SpreadUpdatePatch;
        trim?: PrintTrim;
      }
    ) => {
      try {
        const res = await fetch(
          `/api/sessions/${encodeURIComponent(sessionId)}/bundle`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          }
        );
        if (!res.ok) {
          const errBody = (await res.json().catch(() => null)) as {
            error?: string;
          } | null;
          setErrorMessage(
            errBody?.error ||
              `Could not save changes to server (${res.status}).`
          );
        }
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : "Could not save edits."
        );
      }
    },
    []
  );

  const handleChangeTrim = useCallback(
    (nextTrim: PrintTrim) => {
      if (isBusy) return;
      setTrim(nextTrim);
      if (!bundle) return;
      setBundle((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          issuePlan: {
            ...prev.issuePlan,
            trim: nextTrim,
          },
        };
      });
      void persistBundlePatch(bundle.sessionId, { trim: nextTrim });
    },
    [bundle, isBusy, persistBundlePatch]
  );

  const handleChangeFilmStock = useCallback(
    (nextFilmStock: "portra_50" | "off") => {
      if (isBusy || !bundle) return;
      const nextPlan = {
        ...bundle.issuePlan,
        filmStock: nextFilmStock,
      };
      setBundle((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          issuePlan: nextPlan,
        };
      });
      void persistBundlePatch(bundle.sessionId, { issuePlan: nextPlan });
    },
    [bundle, isBusy, persistBundlePatch]
  );

  const handleUpdateSpread = useCallback(
    (spreadId: string, patch: SpreadUpdatePatch) => {
      if (isBusy || !bundle) return;
      setHasUserEdits(true);
      setBundle((prev) => {
        if (!prev) return prev;
        const nextSpreads = prev.issuePlan.spreads.map((spread) => {
          if (spread.id !== spreadId) return spread;
          return {
            ...spread,
            ...(patch.headline !== undefined
              ? { headline: patch.headline }
              : {}),
            ...(patch.subheadline !== undefined
              ? { subheadline: patch.subheadline }
              : {}),
            ...(patch.note !== undefined ? { note: patch.note } : {}),
            ...(patch.chapterLabel !== undefined
              ? { chapterLabel: patch.chapterLabel }
              : {}),
            ...(patch.captionUpdate
              ? {
                  captions: {
                    ...spread.captions,
                    [patch.captionUpdate.photoId]: patch.captionUpdate.caption,
                  },
                }
              : {}),
          };
        });
        return {
          ...prev,
          issuePlan: {
            ...prev.issuePlan,
            spreads: nextSpreads,
          },
        };
      });
      void persistBundlePatch(bundle.sessionId, { spreadId, patch });
    },
    [bundle, isBusy, persistBundlePatch]
  );

  const handleExportPdf = useCallback(async () => {
    if (!bundle || isBusy) return;
    setPdfErrorMessage(null);
    setPdfBusyMessage("Rendering 300-DPI PDF...");
    try {
      const exportTrim = bundle.issuePlan.trim;
      const res = await fetch(
        `/api/sessions/${encodeURIComponent(bundle.sessionId)}/pdf`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bundle, trim: exportTrim }),
        }
      );

      if (!res.ok) {
        const errPayload = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(
          errPayload?.error || `PDF export failed (${res.status})`
        );
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `yearzine-${bundle.issuePlan.year}-${exportTrim}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setPdfErrorMessage(
        err instanceof Error ? err.message : "Could not render 300-DPI PDF."
      );
    } finally {
      setPdfBusyMessage(null);
    }
  }, [bundle, isBusy]);

  const handleCancelPipeline = useCallback(() => {
    pipelineAbortRef.current?.abort();
    pipelineAbortRef.current = null;
    setPendingDensity(null);
    setBusyMessage(null);
    setPipelineStages(null);
  }, []);

  const handleCancelUpload = useCallback(() => {
    uploadAbortRef.current?.abort();
    uploadAbortRef.current = null;
    setUploadProgress(null);
    setBusyMessage(null);
  }, []);

  const handleResetArchive = useCallback(() => {
    if (isBusy) return;
    if (!confirmDiscardEditsIfNeeded()) return;
    saveActiveSessionMeta(null);
    setBundle(null);
    setHasUserEdits(false);
    setViewMode("book");
    setActiveSpreadIndex(0);
    setDecisionsOpen(false);
    setErrorMessage(null);
    setPdfErrorMessage(null);
    setBusyMessage(null);
    setPipelineStages(null);
  }, [confirmDiscardEditsIfNeeded, isBusy]);

  // Keyboard ArrowLeft / ArrowRight navigation in Book view
  useEffect(() => {
    if (!bundle || viewMode !== "book" || decisionsOpen) {
      return;
    }
    const total = bundle.issuePlan.spreads.length;

    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        setActiveSpreadIndex((prev) => Math.max(0, prev - 1));
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        setActiveSpreadIndex((prev) => Math.min(total - 1, prev + 1));
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [bundle, viewMode, decisionsOpen]);

  const folderAttrs: FolderInputProps = {
    webkitdirectory: "",
    directory: "",
  };

  // =========================================================================
  // INTAKE DESK
  // =========================================================================
  if (!bundle) {
    return (
      <div
        style={{
          minHeight: "100vh",
          background: "var(--studio-bg)",
          color: "var(--studio-ink)",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <header
          className="yz-studio-bar"
          style={{
            height: "44px",
            minHeight: "44px",
            background: "var(--studio-bar)",
            borderBottom: "1px solid var(--studio-rule)",
            padding: "0 24px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Link
            href="/"
            className="font-display"
            style={{
              fontSize: "20px",
              fontWeight: 800,
              letterSpacing: "0.01em",
              color: "inherit",
              textDecoration: "none",
            }}
          >
            YEARZINE
          </Link>
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <Link
              href="/lookbook"
              style={{
                fontSize: "13px",
                fontWeight: 500,
                color: "var(--studio-ink)",
                textDecoration: "underline",
                textUnderlineOffset: "4px",
              }}
            >
              View visual direction studies
            </Link>
          </div>
        </header>

        <main
          style={{
            flex: 1,
            width: "100%",
            maxWidth: "1180px",
            margin: "0 auto",
            padding: "36px 28px 40px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: "24px",
          }}
        >
          {/* Editorial masthead + Primary demo trigger */}
          <section
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "flex-end",
              justifyContent: "space-between",
              gap: "20px",
              paddingBottom: "22px",
              borderBottom: "1px solid var(--studio-rule)",
            }}
          >
            <div style={{ maxWidth: "660px" }}>
              <h1
                className="font-display"
                style={{
                  margin: 0,
                  fontSize: "clamp(52px, 6.2vw, 76px)",
                  fontWeight: 800,
                  lineHeight: 0.88,
                  letterSpacing: "-0.015em",
                  color: "var(--studio-ink)",
                }}
              >
                YEARZINE
              </h1>
              <p
                className="font-serif"
                style={{
                  margin: "12px 0 0",
                  fontSize: "20px",
                  lineHeight: 1.35,
                  color: "var(--studio-ink)",
                  fontStyle: "normal",
                }}
              >
                Turn a year of camera-roll photographs into an art-directed,
                print-ready annual magazine.
              </p>
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-end",
                gap: "8px",
                minHeight: "64px",
                justifyContent: "flex-end",
              }}
            >
              <button
                type="button"
                className="yz-btn yz-btn-primary"
                onClick={handleGenerateDemo}
                disabled={isBusy}
                style={{
                  padding: "12px 20px",
                  fontSize: "14px",
                  fontWeight: 600,
                }}
              >
                Generate 2026 Demo Issue (100 photos)
              </button>
              {busyMessage && !pipelineStages && !uploadProgress && (
                <span
                  className="font-mono"
                  role="status"
                  style={{ fontSize: "12px", color: "var(--studio-muted)" }}
                >
                  {busyMessage}
                </span>
              )}
            </div>
          </section>

          {pipelineStages && (
            <PipelineProgressBar
              stages={pipelineStages}
              busyMessage={busyMessage}
              onCancel={handleCancelPipeline}
            />
          )}

          {errorMessage && (
            <ErrorBanner
              message={errorMessage}
              onDismiss={() => setErrorMessage(null)}
              onRetry={retryTarget ? handleRetryLast : undefined}
            />
          )}

          {/* 35mm Contact-Sheet Proof Strip */}
          <section aria-label="2026 Demo Archive Contact Sheet">
            <div
              style={{
                display: "flex",
                alignItems: "baseline",
                justifyContent: "space-between",
                marginBottom: "10px",
              }}
            >
              <h2
                style={{
                  margin: 0,
                  fontSize: "14px",
                  fontWeight: 600,
                  color: "var(--studio-ink)",
                }}
              >
                2026 archive contact sheet
              </h2>
              <span
                className="font-mono"
                style={{ fontSize: "12px", color: "var(--studio-muted)" }}
              >
                Singapore · Penang · Tokyo · Kyoto · Taipei · 100 plates
              </span>
            </div>

            <div
              style={{
                background: "#181715",
                padding: "12px",
                border: "1px solid #161513",
              }}
            >
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(10, minmax(0, 1fr))",
                  gap: "8px",
                }}
              >
                {CONTACT_SHEET_FRAMES.map((frame, idx) => (
                  <figure
                    key={frame.src}
                    style={{
                      margin: 0,
                      display: "flex",
                      flexDirection: "column",
                      gap: "5px",
                    }}
                  >
                    <div
                      style={{
                        aspectRatio: "4 / 5",
                        overflow: "hidden",
                        background: "#262420",
                        border: "1px solid rgba(250, 248, 243, 0.16)",
                      }}
                    >
                      <img
                        src={frame.src}
                        alt={`${frame.city} ${frame.date}`}
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: "cover",
                          display: "block",
                        }}
                      />
                    </div>
                    <figcaption
                      className="font-mono"
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: "12px",
                        color: "#e6dfd1",
                        lineHeight: 1.15,
                      }}
                    >
                      <span>{String(idx + 1).padStart(2, "0")}</span>
                      <span>{frame.date}</span>
                    </figcaption>
                  </figure>
                ))}
              </div>
            </div>
          </section>

          {/* Two-column editorial intake table: Local Camera Roll + Google Photos */}
          <section
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
              gap: "28px",
              paddingTop: "18px",
              borderTop: "1px solid var(--studio-rule)",
            }}
          >
            {/* Local Camera Roll upload zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!isBusy) setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (isBusy) return;
                if (e.dataTransfer.files?.length) {
                  void handleUploadFiles(e.dataTransfer.files);
                }
              }}
              style={{
                padding: "18px 20px",
                background: isDragging ? "#efeae0" : "var(--sheet-paper)",
                border: isDragging
                  ? "1px solid var(--studio-ink)"
                  : "1px dashed #b9b09e",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: "14px",
              }}
            >
              <div>
                <h2
                  style={{
                    margin: 0,
                    fontSize: "16px",
                    fontWeight: 600,
                    color: "var(--studio-ink)",
                  }}
                >
                  Local camera roll
                </h2>
                <p
                  style={{
                    margin: "6px 0 0",
                    fontSize: "13px",
                    color: "var(--studio-muted)",
                    lineHeight: 1.45,
                  }}
                >
                  Drop up to 12,000 photos or a full-year folder (JPEG, PNG,
                  HEIC, WebP, AVIF). Archives over 250 frames are pre-screened
                  on your device before curation.
                </p>
              </div>

              {uploadProgress && (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      fontSize: "12px",
                    }}
                  >
                    <span className="font-mono" style={{ color: "var(--studio-ink)" }}>
                      Uploaded {uploadProgress.uploaded} / {uploadProgress.total} frames...
                    </span>
                    <button
                      type="button"
                      className="yz-btn"
                      onClick={handleCancelUpload}
                      style={{ fontSize: "12px", padding: "4px 9px" }}
                    >
                      Cancel upload
                    </button>
                  </div>
                  <div
                    style={{
                      width: "100%",
                      height: "4px",
                      background: "#E6DFD0",
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        width: `${Math.round(
                          (uploadProgress.uploaded / uploadProgress.total) * 100
                        )}%`,
                        height: "100%",
                        background: "#161513",
                        transition: "width 140ms ease",
                      }}
                    />
                  </div>
                </div>
              )}

              {uploadNotice && !uploadProgress && (
                <p
                  className="font-mono"
                  style={{
                    margin: 0,
                    fontSize: "12px",
                    color: "var(--studio-muted)",
                  }}
                >
                  {uploadNotice}
                </p>
              )}

              <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  style={{ display: "none" }}
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      void handleUploadFiles(e.target.files);
                      e.target.value = "";
                    }
                  }}
                />
                <input
                  ref={folderInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  {...folderAttrs}
                  style={{ display: "none" }}
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      void handleUploadFiles(e.target.files);
                      e.target.value = "";
                    }
                  }}
                />
                <button
                  type="button"
                  className="yz-btn"
                  disabled={isBusy}
                  onClick={() => fileInputRef.current?.click()}
                >
                  Select photos
                </button>
                <button
                  type="button"
                  className="yz-btn"
                  disabled={isBusy}
                  onClick={() => folderInputRef.current?.click()}
                >
                  Select folder
                </button>
              </div>
            </div>

            {/* Google Photos import */}
            <div
              style={{
                padding: "18px 20px",
                background: "var(--sheet-paper)",
                border: "1px solid var(--studio-rule)",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: "14px",
              }}
            >
              <div>
                <h2
                  style={{
                    margin: 0,
                    fontSize: "16px",
                    fontWeight: 600,
                    color: "var(--studio-ink)",
                  }}
                >
                  Google Photos library
                </h2>
                <p
                  style={{
                    margin: "6px 0 0",
                    fontSize: "13px",
                    color: "var(--studio-muted)",
                    lineHeight: 1.45,
                  }}
                >
                  Select up to 2,000 photos per batch (stack batches up to
                  12,000) through the Google Photos Picker API.
                </p>
              </div>

              <div>
                <button
                  type="button"
                  className="yz-btn"
                  disabled={isBusy}
                  onClick={() => setGoogleModalOpen(true)}
                >
                  Connect Google Photos
                </button>
              </div>
            </div>
          </section>
        </main>

        <GooglePhotosPickerModal
          open={googleModalOpen}
          onClose={() => setGoogleModalOpen(false)}
          onImported={(sessionId) => {
            void handleGoogleImported(sessionId);
          }}
        />
      </div>
    );
  }

  // =========================================================================
  // ACTIVE MAGAZINE STUDIO
  // =========================================================================
  const { issuePlan, decisions } = bundle;
  const spreads = issuePlan.spreads;
  const safeIndex = Math.min(activeSpreadIndex, Math.max(0, spreads.length - 1));
  const activeSpread = spreads[safeIndex];
  const totalPages = spreads.length * 2;
  const trimAspectRatio =
    issuePlan.trim === "us_magazine"
      ? 1.535
      : issuePlan.trim === "a4"
        ? 1.414
        : 1.410;
  const activeDensity = pendingDensity ?? issuePlan.density;

  const showFallbackNotice =
    Boolean(decisions.geminiWarning) ||
    (!serverGeminiConfigured &&
      decisions.pipelineMode === "deterministic_fallback" &&
      bundle.sessionId !== "demo-2026");

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "var(--studio-bg)",
        color: "var(--studio-ink)",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* Compact 44px #EFEAE0 Studio Bar */}
      <header
        className="yz-no-print yz-studio-bar"
        style={{
          minHeight: "44px",
          background: "var(--studio-bar)",
          borderBottom: "1px solid var(--studio-rule)",
          padding: "4px 14px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "8px",
        }}
      >
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "8px",
            minWidth: 0,
          }}
        >
          <button
            type="button"
            onClick={handleResetArchive}
            disabled={isBusy}
            title="Back to Yearzine home"
            aria-label="Back to Yearzine home"
            className="font-display"
            style={{
              background: "transparent",
              border: "none",
              padding: 0,
              color: "inherit",
              cursor: isBusy ? "not-allowed" : "pointer",
              fontSize: "20px",
              fontWeight: 800,
              letterSpacing: "0.01em",
              lineHeight: 1,
            }}
          >
            YEARZINE
          </button>
          <span
            aria-hidden="true"
            style={{ width: "1px", height: "16px", background: "#cfc6b4" }}
          />
          <span
            className="font-mono"
            style={{
              fontSize: "12px",
              color: "var(--studio-muted)",
              whiteSpace: "nowrap",
            }}
          >
            {decisions.totalIngested} ingested · {decisions.totalKept} kept ·{" "}
            {decisions.totalCut} cut · {totalPages}p
          </span>
        </div>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "5px",
            minWidth: 0,
            maxWidth: "100%",
          }}
        >
          {/* View toggle: Book | Flat-plan */}
          <div className="yz-seg-group" role="group" aria-label="View mode">
            <button
              type="button"
              className="yz-seg-btn"
              data-active={viewMode === "book"}
              onClick={() => setViewMode("book")}
            >
              Book
            </button>
            <button
              type="button"
              className="yz-seg-btn"
              data-active={viewMode === "flatplan"}
              onClick={() => setViewMode("flatplan")}
            >
              Flat-plan
            </button>
          </div>

          {/* Density toggle: Loud | Editorial | Quiet */}
          <div
            className="yz-seg-group"
            role="group"
            aria-label="Editorial density"
          >
            {DENSITY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className="yz-seg-btn"
                data-active={activeDensity === opt.value}
                disabled={isBusy}
                onClick={() => {
                  void handleChangeDensity(opt.value);
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Trim toggle: A4 | US Mag */}
          <div className="yz-seg-group" role="group" aria-label="Trim size">
            {TRIM_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className="yz-seg-btn"
                data-active={issuePlan.trim === opt.value}
                disabled={isBusy}
                onClick={() => handleChangeTrim(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Portra 400 (50% iPhone film grade) toggle: On | Off */}
          <div
            className="yz-seg-group"
            role="group"
            aria-label="Portra 400 film grade"
            title="Applies an 80% Kodak Portra 400 analog color grade to magazine photographs"
          >
            <span
              style={{
                fontSize: "12px",
                fontWeight: 500,
                lineHeight: 1,
                padding: "0.42rem 0.55rem",
                color: "var(--studio-ink)",
                borderRight: "1px solid var(--studio-rule)",
                background: "var(--studio-bar)",
                whiteSpace: "nowrap",
              }}
            >
              Portra 400
            </span>
            <button
              type="button"
              className="yz-seg-btn"
              data-active={(issuePlan.filmStock ?? "portra_50") === "portra_50"}
              disabled={isBusy}
              onClick={() => handleChangeFilmStock("portra_50")}
            >
              On
            </button>
            <button
              type="button"
              className="yz-seg-btn"
              data-active={issuePlan.filmStock === "off"}
              disabled={isBusy}
              onClick={() => handleChangeFilmStock("off")}
            >
              Off
            </button>
          </div>

          <button
            type="button"
            className="yz-btn"
            aria-label="Editorial decisions"
            style={{ padding: "5px 7px", fontSize: "12px", whiteSpace: "nowrap" }}
            onClick={() => setDecisionsOpen(true)}
          >
            Decisions ({decisions.totalCut} cut ·{" "}
            {decisions.critic.scoreAfter.toFixed(1)})
          </button>

          {bundle.sessionId !== "demo-2026" && (
            <button
              type="button"
              className="yz-btn"
              style={{ padding: "5px 8px", fontSize: "12px" }}
              disabled={isBusy}
              onClick={() => setGoogleModalOpen(true)}
            >
              + Add batch
            </button>
          )}

          <button
            type="button"
            className="yz-btn"
            style={{ padding: "5px 8px", fontSize: "12px" }}
            disabled={isBusy}
            onClick={() => {
              void handleRecurate();
            }}
          >
            Re-curate
          </button>

          <button
            type="button"
            className="yz-btn yz-btn-primary"
            style={{ padding: "5px 10px", fontSize: "12px" }}
            disabled={isBusy}
            onClick={() => {
              void handleExportPdf();
            }}
          >
            {pdfBusyMessage
              ? "Rendering 300-DPI PDF..."
              : `Export ${formatPrintTrim(issuePlan.trim)} PDF`}
          </button>

          <button
            type="button"
            className="yz-btn"
            style={{ padding: "5px 8px", fontSize: "12px" }}
            disabled={isBusy}
            onClick={handleResetArchive}
          >
            New archive
          </button>
        </div>
      </header>

      {pipelineStages && (
        <div
          className="yz-no-print"
          style={{
            background: "#FAF8F3",
            borderBottom: "1px solid var(--studio-rule)",
            padding: "8px 18px",
          }}
        >
          <PipelineProgressBar
            stages={pipelineStages}
            busyMessage={busyMessage}
            compact
            onCancel={handleCancelPipeline}
          />
        </div>
      )}

      {showFallbackNotice && !pipelineStages && (
        <div
          className="yz-no-print"
          style={{
            padding: "7px 18px",
            background: "#F6F3EC",
            borderBottom: "1px solid var(--studio-rule)",
            fontSize: "12px",
            color: "#3D3932",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "10px",
          }}
        >
          <span>
            {decisions.geminiWarning ||
              "Timestamp-only preview — add GEMINI_API_KEY to .env and click Re-curate for Gemini 4 curation."}
          </span>
          <button
            type="button"
            className="yz-btn"
            disabled={isBusy}
            style={{ fontSize: "12px", padding: "4px 10px" }}
            onClick={() => {
              void handleRecurate();
            }}
          >
            Re-curate
          </button>
        </div>
      )}

      {uploadNotice && !pipelineStages && (
        <div
          className="yz-no-print"
          style={{
            padding: "6px 18px",
            background: "#F6F3EC",
            borderBottom: "1px solid var(--studio-rule)",
            fontSize: "12px",
            color: "#575248",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span>{uploadNotice}</span>
          <button
            type="button"
            className="yz-btn"
            style={{ fontSize: "12px", padding: "3px 8px" }}
            onClick={() => setUploadNotice(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {errorMessage && (
        <div className="yz-no-print" style={{ padding: "8px 18px 0" }}>
          <ErrorBanner
            message={errorMessage}
            onDismiss={() => setErrorMessage(null)}
            onRetry={retryTarget ? handleRetryLast : undefined}
          />
        </div>
      )}

      {pdfErrorMessage && (
        <div
          className="yz-no-print"
          role="alert"
          style={{
            padding: "8px 18px",
            borderBottom: "1px solid #A8261A",
            background: "#FDF2F0",
            color: "#7A1910",
            fontSize: "12px",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "10px",
          }}
        >
          <span>{pdfErrorMessage}</span>
          <div style={{ display: "flex", gap: "8px" }}>
            <button
              type="button"
              className="yz-btn"
              style={{ fontSize: "12px", padding: "4px 10px" }}
              onClick={() => {
                void handleExportPdf();
              }}
            >
              Retry
            </button>
            <button
              type="button"
              className="yz-btn"
              style={{ fontSize: "12px", padding: "4px 10px" }}
              onClick={() => window.print()}
            >
              Print via browser
            </button>
            <button
              type="button"
              className="yz-btn"
              style={{ fontSize: "12px", padding: "4px 10px" }}
              onClick={() => setPdfErrorMessage(null)}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {viewMode === "flatplan" ? (
        <main style={{ flex: 1, background: "var(--studio-bg)" }}>
          <FlatPlanWall
            issuePlan={issuePlan}
            photosById={photosById}
            activeIndex={safeIndex}
            onSelectSpread={(index) => {
              setActiveSpreadIndex(index);
              setViewMode("book");
            }}
          />
        </main>
      ) : (
        <main
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "14px 20px 12px",
            gap: "12px",
          }}
        >
          {/* Open 2-page spread stage (~86% of viewport) */}
          <div
            className="yz-book-stage"
            style={{
              flex: 1,
              width: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "16px",
              minHeight: 0,
            }}
          >
            <button
              type="button"
              className="yz-btn yz-no-print yz-nav-arrow"
              aria-label="Previous spread"
              disabled={safeIndex === 0}
              onClick={() => setActiveSpreadIndex((prev) => Math.max(0, prev - 1))}
              style={{ flexShrink: 0, padding: "8px 11px", fontSize: "13px" }}
            >
              ←
            </button>

            <div
              className="yz-spread-frame"
              style={{
                width: `min(1180px, 84vw, calc((100vh - 146px) * ${trimAspectRatio}))`,
              }}
            >
              {activeSpread && (
                <SpreadRenderer
                  issue={issuePlan}
                  spread={activeSpread}
                  photosById={photosById}
                  editable={!isBusy}
                  onUpdateSpread={handleUpdateSpread}
                />
              )}
            </div>

            <button
              type="button"
              className="yz-btn yz-no-print yz-nav-arrow"
              aria-label="Next spread"
              disabled={safeIndex >= spreads.length - 1}
              onClick={() =>
                setActiveSpreadIndex((prev) =>
                  Math.min(spreads.length - 1, prev + 1)
                )
              }
              style={{ flexShrink: 0, padding: "8px 11px", fontSize: "13px" }}
            >
              →
            </button>
          </div>

          {/* Bottom spread scrubber + inline-edit hint */}
          <footer
            className="yz-no-print"
            style={{
              width: "100%",
              maxWidth: "1360px",
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "8px",
              paddingTop: "6px",
              borderTop: "1px solid var(--studio-rule)",
            }}
          >
            <nav
              aria-label="Spread navigation"
              style={{
                display: "flex",
                flexWrap: spreads.length > 10 ? "nowrap" : "wrap",
                overflowX: spreads.length > 10 ? "auto" : "visible",
                maxWidth: spreads.length > 10 ? "min(960px, 100%)" : "100%",
                alignItems: "center",
                gap: "2px",
                paddingBottom: spreads.length > 10 ? "2px" : "0",
              }}
            >
              {spreads.map((spread, idx) => {
                const isActive = idx === safeIndex;
                const label = `${formatSpreadFolio(spread, idx)} ${getSpreadLabel(
                  spread,
                  idx
                )}`;
                return (
                  <button
                    key={spread.id}
                    type="button"
                    onClick={() => setActiveSpreadIndex(idx)}
                    aria-current={isActive ? "page" : undefined}
                    style={{
                      padding: "4px 7px",
                      fontSize: "12px",
                      fontWeight: isActive ? 600 : 400,
                      fontFamily: "var(--font-sans), sans-serif",
                      border: isActive
                        ? "1px solid var(--studio-ink)"
                        : "1px solid transparent",
                      background: isActive ? "var(--studio-ink)" : "transparent",
                      color: isActive ? "var(--studio-bg)" : "var(--studio-muted)",
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </nav>

            <span
              className="font-mono"
              style={{
                fontSize: "12px",
                color: "var(--studio-muted)",
              }}
            >
              {isBusy
                ? "Editing paused while processing..."
                : hasUserEdits
                  ? "Edits saved to session · Click any headline, note, or caption"
                  : "Click any headline, note, or caption to edit inline"}
            </span>
          </footer>
        </main>
      )}

      <EditorialDecisionsDrawer
        open={decisionsOpen}
        bundle={bundle}
        photosById={photosById}
        onClose={() => setDecisionsOpen(false)}
        onJumpToSpread={(spreadId) => {
          const targetIdx = spreads.findIndex((s) => s.id === spreadId);
          if (targetIdx >= 0) {
            setActiveSpreadIndex(targetIdx);
            setViewMode("book");
          }
        }}
      />

      <GooglePhotosPickerModal
        open={googleModalOpen}
        sessionId={bundle.sessionId !== "demo-2026" ? bundle.sessionId : null}
        onClose={() => setGoogleModalOpen(false)}
        onImported={(sessionId) => {
          void handleGoogleImported(sessionId);
        }}
      />
    </div>
  );
}

function ErrorBanner({
  message,
  onDismiss,
  onRetry,
}: {
  message: string;
  onDismiss: () => void;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      style={{
        padding: "9px 14px",
        border: "1px solid #A8261A",
        background: "#FDF2F0",
        color: "#7A1910",
        fontSize: "12px",
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "10px",
      }}
    >
      <span>{message}</span>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
        {onRetry && (
          <button
            type="button"
            className="yz-btn"
            style={{ fontSize: "12px", padding: "4px 9px" }}
            onClick={onRetry}
          >
            Retry
          </button>
        )}
        <button
          type="button"
          className="yz-btn"
          style={{ fontSize: "12px", padding: "4px 9px" }}
          onClick={onDismiss}
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}

function PipelineProgressBar({
  stages,
  busyMessage,
  compact = false,
  onCancel,
}: {
  stages: StageStateMap;
  busyMessage: string | null;
  compact?: boolean;
  onCancel?: () => void;
}) {
  return (
    <div
      role="status"
      aria-label="Editorial pipeline progress"
      style={{
        border: compact ? "none" : "1px solid var(--studio-rule)",
        background: compact ? "transparent" : "var(--sheet-paper)",
        padding: compact ? "0" : "12px 16px",
        display: "flex",
        flexDirection: "column",
        gap: compact ? "6px" : "8px",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
        }}
      >
        <div
          style={{
            flex: 1,
            display: "grid",
            gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
            gap: "12px",
          }}
        >
          {PIPELINE_STAGES.map((stage, idx) => {
            const entry = stages[stage.key];
            const isDone = entry.status === "done";
            const isActive = entry.status === "started";
            return (
              <div
                key={stage.key}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "4px",
                  borderTop: isDone
                    ? "2px solid #161513"
                    : isActive
                      ? "2px solid #7A5908"
                      : "2px solid #D8D0C1",
                  paddingTop: "6px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "6px",
                  }}
                >
                  <span
                    style={{
                      fontSize: "12px",
                      fontWeight: isActive || isDone ? 600 : 400,
                      color:
                        isDone || isActive
                          ? "var(--studio-ink)"
                          : "var(--studio-muted)",
                    }}
                  >
                    {idx + 1}. {stage.label}
                  </span>
                  <span
                    className="font-mono"
                    style={{ fontSize: "12px", color: "var(--studio-muted)" }}
                  >
                    {isDone ? "Done" : isActive ? "Active" : "Pending"}
                  </span>
                </div>
                {!compact && entry.summary && (
                  <span
                    className="font-mono"
                    style={{
                      fontSize: "12px",
                      color: "var(--studio-muted)",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {entry.summary}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {onCancel && (
          <button
            type="button"
            className="yz-btn"
            onClick={onCancel}
            style={{ fontSize: "12px", padding: "5px 10px", flexShrink: 0 }}
          >
            Cancel
          </button>
        )}
      </div>

      {compact && busyMessage && (
        <div
          className="font-mono"
          style={{ fontSize: "12px", color: "var(--studio-muted)" }}
        >
          {busyMessage}
        </div>
      )}
    </div>
  );
}
