"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { FlatPlanWall, formatSpreadFolio, getSpreadLabel } from "@/components/FlatPlanWall";
import { GooglePhotosPickerModal } from "@/components/GooglePhotosPickerModal";
import { SpreadRenderer } from "@/components/templates/SpreadRenderer";
import type { SpreadUpdatePatch } from "@/components/templates/types";
import type {
  DensityPreset,
  IssueBundle,
  PhotoAsset,
  PrintTrim,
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

const UPLOAD_BATCH_SIZE = 5;

const DENSITY_OPTIONS: { value: DensityPreset; label: string }[] = [
  { value: "loud", label: "Loud" },
  { value: "editorial", label: "Editorial" },
  { value: "quiet", label: "Quiet" },
];

const TRIM_OPTIONS: { value: PrintTrim; label: string }[] = [
  { value: "a4", label: "A4" },
  { value: "us_magazine", label: "US Mag" },
];

type FolderInputProps = React.InputHTMLAttributes<HTMLInputElement> & {
  webkitdirectory?: string;
  directory?: string;
};

function isImageFile(file: File): boolean {
  if (file.type.startsWith("image/")) return true;
  return /\.(jpe?g|png|webp|heic|heif|avif)$/i.test(file.name);
}

/**
 * Main Yearzine studio: Intake Desk (demo archive, local camera roll, Google Photos)
 * and Active Magazine Studio (Book view with inline editing + Flat-plan Wall).
 */
export function StudioApp() {
  const [bundle, setBundle] = useState<IssueBundle | null>(null);
  const [viewMode, setViewMode] = useState<"book" | "flatplan">("book");
  const [activeSpreadIndex, setActiveSpreadIndex] = useState(0);
  const [density, setDensity] = useState<DensityPreset>("editorial");
  const [trim, setTrim] = useState<PrintTrim>("a4");
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [googleModalOpen, setGoogleModalOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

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
      nextTrim: PrintTrim
    ) => {
      const res = await fetch("/api/issues/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          density: nextDensity,
          trim: nextTrim,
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
      return (await res.json()) as IssueBundle;
    },
    []
  );

  const handleGenerateDemo = useCallback(async () => {
    setErrorMessage(null);
    setBusyMessage("Preparing 2026 Demo Issue (36 photos)...");
    try {
      const initRes = await fetch("/api/demo/init", { method: "POST" });
      if (!initRes.ok) {
        throw new Error(`Could not initialize demo archive (${initRes.status})`);
      }
      const { sessionId } = (await initRes.json()) as { sessionId: string };
      const generated = await generateIssueForSession(sessionId, density, trim);
      setBundle(generated);
      setActiveSpreadIndex(0);
      setViewMode("book");
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not load demo issue."
      );
    } finally {
      setBusyMessage(null);
    }
  }, [density, generateIssueForSession, trim]);

  const handleUploadFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const imageFiles = Array.from(fileList).filter(isImageFile);
      if (imageFiles.length === 0) {
        setErrorMessage("No supported image files found in selection.");
        return;
      }

      setErrorMessage(null);
      setBusyMessage(`Creating session for ${imageFiles.length} photos...`);

      try {
        const sessionRes = await fetch("/api/sessions", { method: "POST" });
        if (!sessionRes.ok) {
          throw new Error(`Could not create upload session (${sessionRes.status})`);
        }
        const { sessionId } = (await sessionRes.json()) as { sessionId: string };

        for (let i = 0; i < imageFiles.length; i += UPLOAD_BATCH_SIZE) {
          const batch = imageFiles.slice(i, i + UPLOAD_BATCH_SIZE);
          const uploadedCount = Math.min(
            i + batch.length,
            imageFiles.length
          );
          setBusyMessage(
            `Ingesting photos (${uploadedCount} of ${imageFiles.length})...`
          );

          const formData = new FormData();
          for (const file of batch) {
            formData.append("files", file);
          }

          const uploadRes = await fetch(
            `/api/sessions/${encodeURIComponent(sessionId)}/photos`,
            {
              method: "POST",
              body: formData,
            }
          );
          if (!uploadRes.ok) {
            throw new Error(
              `Photo batch upload failed (${uploadRes.status})`
            );
          }
        }

        setBusyMessage("Sequencing spreads and editorial layout...");
        const generated = await generateIssueForSession(sessionId, density, trim);
        setBundle(generated);
        setActiveSpreadIndex(0);
        setViewMode("book");
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : "Upload failed."
        );
      } finally {
        setBusyMessage(null);
      }
    },
    [density, generateIssueForSession, trim]
  );

  const handleGoogleImported = useCallback(
    async (sessionId: string) => {
      setGoogleModalOpen(false);
      setErrorMessage(null);
      setBusyMessage("Composing Google Photos selection into spreads...");
      try {
        const generated = await generateIssueForSession(sessionId, density, trim);
        setBundle(generated);
        setActiveSpreadIndex(0);
        setViewMode("book");
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Could not compose Google Photos issue."
        );
      } finally {
        setBusyMessage(null);
      }
    },
    [density, generateIssueForSession, trim]
  );

  const handleChangeDensity = useCallback(
    async (nextDensity: DensityPreset) => {
      setDensity(nextDensity);
      if (!bundle) return;
      setErrorMessage(null);
      setBusyMessage(`Applying ${nextDensity} pacing...`);
      try {
        const generated = await generateIssueForSession(
          bundle.sessionId,
          nextDensity,
          trim
        );
        setBundle(generated);
        setActiveSpreadIndex((prev) =>
          Math.min(prev, Math.max(0, generated.issuePlan.spreads.length - 1))
        );
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : "Could not switch density."
        );
      } finally {
        setBusyMessage(null);
      }
    },
    [bundle, generateIssueForSession, trim]
  );

  const handleChangeTrim = useCallback((nextTrim: PrintTrim) => {
    setTrim(nextTrim);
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
  }, []);

  const handleUpdateSpread = useCallback(
    (spreadId: string, patch: SpreadUpdatePatch) => {
      setBundle((prev) => {
        if (!prev) return prev;
        const nextSpreads = prev.issuePlan.spreads.map((spread) => {
          if (spread.id !== spreadId) return spread;
          return {
            ...spread,
            ...(patch.headline !== undefined ? { headline: patch.headline } : {}),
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
    },
    []
  );

  const handleResetArchive = useCallback(() => {
    setBundle(null);
    setViewMode("book");
    setActiveSpreadIndex(0);
    setErrorMessage(null);
    setBusyMessage(null);
  }, []);

  // Keyboard ArrowLeft / ArrowRight navigation in Book view
  useEffect(() => {
    if (!bundle || viewMode !== "book") return;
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
  }, [bundle, viewMode]);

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
          <span
            className="font-display"
            style={{
              fontSize: "20px",
              fontWeight: 800,
              letterSpacing: "0.01em",
            }}
          >
            YEARZINE
          </span>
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
            gap: "28px",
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
              }}
            >
              <button
                type="button"
                className="yz-btn yz-btn-primary"
                onClick={handleGenerateDemo}
                disabled={Boolean(busyMessage)}
                style={{
                  padding: "12px 20px",
                  fontSize: "14px",
                  fontWeight: 600,
                }}
              >
                Generate 2026 Demo Issue (36 photos)
              </button>
              {busyMessage && (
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

          {errorMessage && (
            <div
              role="alert"
              style={{
                padding: "10px 14px",
                border: "1px solid #a8261a",
                background: "#fdf2f0",
                color: "#7a1910",
                fontSize: "13px",
              }}
            >
              {errorMessage}
            </div>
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
                Singapore · Penang · Tokyo · Kyoto · Taipei · 36 plates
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
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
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
                  Drop a batch of JPEGs or choose a local folder. EXIF dates,
                  GPS coordinates, and burst duplicates are grouped on the
                  desk.
                </p>
              </div>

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
                  disabled={Boolean(busyMessage)}
                  onClick={() => fileInputRef.current?.click()}
                >
                  Select photos
                </button>
                <button
                  type="button"
                  className="yz-btn"
                  disabled={Boolean(busyMessage)}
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
                  Pick albums or individual frames directly through the Google
                  Photos Picker API and import them into a fresh session.
                </p>
              </div>

              <div>
                <button
                  type="button"
                  className="yz-btn"
                  disabled={Boolean(busyMessage)}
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
  const trimAspectRatio = issuePlan.trim === "us_magazine" ? 1.535 : 1.414;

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
        className="yz-no-print"
        style={{
          height: "44px",
          minHeight: "44px",
          background: "var(--studio-bar)",
          borderBottom: "1px solid var(--studio-rule)",
          padding: "0 18px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
          overflowX: "auto",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "12px",
            minWidth: 0,
            whiteSpace: "nowrap",
          }}
        >
          <span
            className="font-display"
            style={{
              fontSize: "20px",
              fontWeight: 800,
              letterSpacing: "0.01em",
            }}
          >
            YEARZINE
          </span>
          <span
            aria-hidden="true"
            style={{ width: "1px", height: "16px", background: "#cfc6b4" }}
          />
          <span
            className="font-mono"
            style={{ fontSize: "12px", color: "var(--studio-muted)" }}
          >
            {decisions.totalIngested} ingested · {decisions.totalKept} kept ·{" "}
            {decisions.totalCut} cut · {totalPages} pages
          </span>
          {busyMessage && (
            <span
              className="font-mono"
              role="status"
              style={{ fontSize: "12px", color: "var(--studio-ink)" }}
            >
              · {busyMessage}
            </span>
          )}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
            flexShrink: 0,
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
          <div className="yz-seg-group" role="group" aria-label="Editorial density">
            {DENSITY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className="yz-seg-btn"
                data-active={density === opt.value}
                disabled={Boolean(busyMessage)}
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
                onClick={() => handleChangeTrim(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="yz-btn"
            style={{ padding: "0.4rem 0.7rem", fontSize: "12px" }}
            onClick={handleResetArchive}
          >
            New archive
          </button>
        </div>
      </header>

      {errorMessage && (
        <div
          role="alert"
          style={{
            padding: "8px 18px",
            borderBottom: "1px solid #a8261a",
            background: "#fdf2f0",
            color: "#7a1910",
            fontSize: "12px",
          }}
        >
          {errorMessage}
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
              className="yz-btn yz-no-print"
              aria-label="Previous spread"
              disabled={safeIndex === 0}
              onClick={() => setActiveSpreadIndex((prev) => Math.max(0, prev - 1))}
              style={{ flexShrink: 0, padding: "8px 11px", fontSize: "13px" }}
            >
              ←
            </button>

            <div
              style={{
                width: `min(1180px, 84vw, calc((100vh - 146px) * ${trimAspectRatio}))`,
              }}
            >
              {activeSpread && (
                <SpreadRenderer
                  issue={issuePlan}
                  spread={activeSpread}
                  photosById={photosById}
                  editable={true}
                  onUpdateSpread={handleUpdateSpread}
                />
              )}
            </div>

            <button
              type="button"
              className="yz-btn yz-no-print"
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
                flexWrap: "wrap",
                alignItems: "center",
                gap: "2px",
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
                whiteSpace: "nowrap",
              }}
            >
              Click any headline, note, or caption to edit inline
            </span>
          </footer>
        </main>
      )}
    </div>
  );
}
