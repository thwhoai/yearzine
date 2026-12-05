"use client";

import React, { useState } from "react";

import { DuotoneDefs } from "@/components/DuotoneDefs";
import {
  formatPrintTrim,
  type ChapterColor,
  type DensityPreset,
  type IssuePlan,
  type PhotoAsset,
  type SpreadPlan,
  type SpreadTemplate,
} from "@/lib/schema";

interface FlatPlanWallProps {
  issuePlan: IssuePlan;
  photosById: Record<string, PhotoAsset>;
  activeIndex: number;
  onSelectSpread: (index: number) => void;
}

const STOCK_SWATCH: Record<
  ChapterColor,
  { hex: string; label: string; ink: string }
> = {
  paper: { hex: "#FAF8F3", label: "Uncoated", ink: "#141413" },
  canary: { hex: "#F2C938", label: "Canary", ink: "#141413" },
  sky: { hex: "#B8D8EB", label: "Pale sky", ink: "#102131" },
  navy: { hex: "#132238", label: "Deep navy", ink: "#F5F2EA" },
  rose: { hex: "#E8A6B4", label: "Rose", ink: "#1F1216" },
  vermilion: { hex: "#D93829", label: "Vermilion", ink: "#FAF6F0" },
};

const DENSITY_LABEL: Record<DensityPreset, string> = {
  loud: "Loud",
  editorial: "Editorial",
  quiet: "Quiet",
};

const TEMPLATE_FALLBACK_TITLE: Record<SpreadTemplate, string> = {
  cover_contents: "Cover & contents",
  giant_month_opener: "Month opener",
  personal_memory: "Personal memory",
  duotone_month: "Duotone gallery",
  wrapped_index: "Index catalog",
  quiet_spread: "Quiet interval",
};

export function formatSpreadFolio(spread: SpreadPlan, index: number): string {
  const start = spread.pageNumberStart ?? index * 2 + 1;
  const end = start + 1;
  const p1 = String(start).padStart(2, "0");
  const p2 = String(end).padStart(2, "0");
  return `p. ${p1}–${p2}`;
}

export function getSpreadLabel(spread: SpreadPlan, index: number): string {
  if (spread.template === "cover_contents" || index === 0) {
    return "Cover";
  }
  return (
    spread.chapterLabel?.trim() ||
    spread.headline?.trim() ||
    TEMPLATE_FALLBACK_TITLE[spread.template]
  );
}

/**
 * Responsive 4x2 editorial studio flat-plan wall on #F6F3EC showing every
 * spread in miniature with folios, stock swatches, density labels, and click-to-jump.
 */
export function FlatPlanWall({
  issuePlan,
  photosById,
  activeIndex,
  onSelectSpread,
}: FlatPlanWallProps) {
  const totalPages = issuePlan.spreads.length * 2;
  const trimAspect =
    issuePlan.trim === "us_magazine"
      ? "1.535 / 1"
      : issuePlan.trim === "a4"
        ? "1.414 / 1"
        : "1.410 / 1";
  const presentStocks = Array.from(
    new Set(issuePlan.spreads.map((s) => s.chapterColor))
  );

  return (
    <div
      style={{
        width: "100%",
        maxWidth: "1280px",
        margin: "0 auto",
        padding: "24px 28px 36px",
      }}
    >
      <DuotoneDefs />

      <header
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: "16px",
          paddingBottom: "14px",
          borderBottom: "1px solid var(--studio-rule)",
          marginBottom: "22px",
        }}
      >
        <div>
          <h1
            className="font-display"
            style={{
              margin: 0,
              fontSize: "28px",
              fontWeight: 700,
              lineHeight: 1.05,
              letterSpacing: "-0.01em",
              color: "var(--studio-ink)",
            }}
          >
            Studio flat-plan wall
          </h1>
          <p
            className="font-mono"
            style={{
              margin: "4px 0 0",
              fontSize: "12px",
              color: "var(--studio-muted)",
            }}
          >
            {issuePlan.title} · {totalPages} pages · {issuePlan.spreads.length}{" "}
            spreads · {formatPrintTrim(issuePlan.trim)}
          </p>
        </div>

        <div
          aria-label="Paper stock key"
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "14px",
          }}
        >
          {presentStocks.map((stock) => {
            const meta = STOCK_SWATCH[stock];
            return (
              <span
                key={stock}
                className="font-mono"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  fontSize: "12px",
                  color: "var(--studio-ink)",
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: "12px",
                    height: "12px",
                    background: meta.hex,
                    border: "1px solid rgba(22, 21, 19, 0.28)",
                    display: "inline-block",
                  }}
                />
                {meta.label}
              </span>
            );
          })}
        </div>
      </header>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(270px, 1fr))",
          gap: "22px 20px",
        }}
        role="list"
        aria-label="Issue spreads flat-plan"
      >
        {issuePlan.spreads.map((spread, index) => {
          const isCurrent = index === activeIndex;
          const folio = formatSpreadFolio(spread, index);
          const title = getSpreadLabel(spread, index);
          const stock = STOCK_SWATCH[spread.chapterColor];
          const densityText = DENSITY_LABEL[spread.density];
          const thumbs = spread.photoIds
            .map((id) => photosById[id])
            .filter((p): p is PhotoAsset => Boolean(p));
          const duotoneClass =
            spread.duotone !== "none" ? `yz-duotone-${spread.duotone}` : "";

          return (
            <button
              key={spread.id}
              type="button"
              role="listitem"
              onClick={() => onSelectSpread(index)}
              aria-label={`Open ${folio} ${title} in Book view`}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "8px",
                padding: 0,
                border: "none",
                background: "transparent",
                textAlign: "left",
                cursor: "pointer",
              }}
            >
              {/* Miniature 2-page spread frame */}
              <div
                data-film={issuePlan.filmStock ?? "portra_50"}
                style={{
                  position: "relative",
                  width: "100%",
                  aspectRatio: trimAspect,
                  background: stock.hex,
                  color: stock.ink,
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  overflow: "hidden",
                  border: isCurrent
                    ? "2px solid var(--studio-ink)"
                    : "1px solid #bfb6a6",
                  boxShadow: isCurrent
                    ? "0 10px 22px rgba(22, 21, 19, 0.14)"
                    : "0 4px 12px rgba(22, 21, 19, 0.06)",
                }}
              >
                <MiniSpreadPreview
                  spread={spread}
                  thumbs={thumbs}
                  duotoneClass={duotoneClass}
                  stockInk={stock.ink}
                />
                {/* Center gutter crease */}
                <div
                  aria-hidden="true"
                  style={{
                    position: "absolute",
                    top: 0,
                    bottom: 0,
                    left: "50%",
                    width: "10px",
                    transform: "translateX(-50%)",
                    background:
                      "linear-gradient(90deg, rgba(22,21,19,0), rgba(22,21,19,0.16) 50%, rgba(22,21,19,0))",
                    pointerEvents: "none",
                  }}
                />
              </div>

              {/* Metadata strip under miniature */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "8px",
                  paddingTop: "2px",
                  borderTop: "1px solid var(--studio-rule)",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "baseline",
                    gap: "8px",
                    minWidth: 0,
                  }}
                >
                  <span
                    className="font-mono"
                    style={{
                      fontSize: "12px",
                      color: "var(--studio-muted)",
                      flexShrink: 0,
                    }}
                  >
                    {folio}
                  </span>
                  <span
                    style={{
                      fontSize: "13px",
                      fontWeight: 600,
                      color: "var(--studio-ink)",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {title}
                  </span>
                </div>

                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    flexShrink: 0,
                  }}
                >
                  <span
                    title={`Paper stock: ${stock.label}`}
                    style={{
                      width: "10px",
                      height: "10px",
                      background: stock.hex,
                      border: "1px solid rgba(22, 21, 19, 0.3)",
                      display: "inline-block",
                    }}
                  />
                  <span
                    className="font-mono"
                    style={{
                      fontSize: "12px",
                      color: "var(--studio-muted)",
                    }}
                  >
                    {densityText}
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function MiniThumb({
  src,
  isIphone = false,
  isDuotone = false,
  className,
  style,
}: {
  src: string;
  isIphone?: boolean;
  isDuotone?: boolean;
  className?: string;
  style?: React.CSSProperties;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        aria-hidden="true"
        style={{
          width: "100%",
          height: "100%",
          background: "#EAE4D6",
          border: "1px solid rgba(22, 21, 19, 0.12)",
          ...style,
        }}
      />
    );
  }

  return (
    <img
      src={src}
      alt=""
      data-iphone={isIphone ? "true" : "false"}
      data-duotone={isDuotone ? "true" : "false"}
      className={className}
      onError={() => setFailed(true)}
      style={{
        width: "100%",
        height: "100%",
        objectFit: "cover",
        display: "block",
        ...style,
      }}
    />
  );
}

function MiniSpreadPreview({
  spread,
  thumbs,
  duotoneClass,
  stockInk,
}: {
  spread: SpreadPlan;
  thumbs: PhotoAsset[];
  duotoneClass: string;
  stockInk: string;
}) {
  const src = (idx: number) => thumbs[idx]?.thumbUrl || thumbs[idx]?.url || "";

  if (spread.template === "cover_contents") {
    return (
      <>
        <div style={{ position: "relative", overflow: "hidden" }}>
          {src(0) && (
            <MiniThumb src={src(0)} isIphone={Boolean(thumbs[0]?.isIphone)} />
          )}
          <span
            className="font-display"
            style={{
              position: "absolute",
              top: "8px",
              left: "8px",
              fontSize: "15px",
              fontWeight: 800,
              color: "#F2C938",
              lineHeight: 0.9,
              letterSpacing: "-0.01em",
              textShadow: "0 1px 3px rgba(0,0,0,0.55)",
            }}
          >
            YEARZINE
          </span>
        </div>
        <div
          style={{
            background: "#FAF8F3",
            padding: "10px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          <span
            className="font-display"
            style={{
              fontSize: "13px",
              fontWeight: 800,
              lineHeight: 0.95,
              letterSpacing: "-0.01em",
              color: "#161513",
            }}
          >
            CONTENTS
          </span>
          <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            {[0, 1, 2, 3].map((row) => (
              <div
                key={row}
                style={{
                  height: "6px",
                  borderBottom: "1px solid #DFD8C8",
                  display: "flex",
                  justifyContent: "space-between",
                }}
              >
                <span
                  style={{
                    width: "48%",
                    height: "3px",
                    background: "rgba(22,21,19,0.22)",
                  }}
                />
                <span
                  style={{
                    width: "26%",
                    height: "4px",
                    background: "rgba(22,21,19,0.14)",
                  }}
                />
              </div>
            ))}
          </div>
          <div style={{ height: "4px", borderTop: "1px solid #161513" }} />
        </div>
      </>
    );
  }

  if (spread.template === "personal_memory") {
    return (
      <>
        <div style={{ position: "relative", overflow: "visible" }}>
          {src(0) && (
            <MiniThumb
              src={src(0)}
              isIphone={Boolean(thumbs[0]?.isIphone)}
              style={{
                position: "absolute",
                inset: 0,
                width: "122%",
                maxWidth: "none",
              }}
            />
          )}
        </div>
        <div
          style={{
            position: "relative",
            padding: "10px 10px 10px 28%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          <span
            className="font-serif"
            style={{ fontSize: "12px", lineHeight: 1.1, color: stockInk }}
          >
            {spread.chapterLabel || "Memory"}
          </span>
          {src(1) && (
            <div
              style={{
                width: "54%",
                aspectRatio: "4 / 5",
                border: "2px solid #FAF8F3",
                overflow: "hidden",
              }}
            >
              <MiniThumb src={src(1)} isIphone={Boolean(thumbs[1]?.isIphone)} />
            </div>
          )}
        </div>
      </>
    );
  }

  if (spread.template === "giant_month_opener") {
    const openerWord = (spread.chapterLabel || "AUGUST").toUpperCase();
    const splitAt = Math.max(1, Math.floor(openerWord.length / 2));
    const leftOpenerThumbs =
      thumbs.length === 2 ? [thumbs[0]] : thumbs.slice(0, 2);
    const rightOpenerThumbs =
      thumbs.length === 2 ? [thumbs[1]] : thumbs.slice(2, 4);
    return (
      <>
        <div
          style={{
            padding: "8px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          <span
            className="font-display"
            style={{
              fontSize: "20px",
              fontWeight: 800,
              lineHeight: 0.84,
              letterSpacing: "-0.02em",
              textAlign: "right",
              color: stockInk,
            }}
          >
            {openerWord.slice(0, splitAt)}
          </span>
          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                leftOpenerThumbs.length === 1 ? "1fr" : "1fr 1fr",
              gap: "4px",
            }}
          >
            {leftOpenerThumbs.map((p) => (
              <div
                key={p.id}
                style={{
                  aspectRatio: "4 / 3",
                  border: "2px solid #FAF8F3",
                  overflow: "hidden",
                }}
              >
                <MiniThumb src={p.thumbUrl || p.url} isIphone={Boolean(p.isIphone)} />
              </div>
            ))}
          </div>
        </div>
        <div
          style={{
            padding: "8px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          <span
            className="font-display"
            style={{
              fontSize: "20px",
              fontWeight: 800,
              lineHeight: 0.84,
              letterSpacing: "-0.02em",
              textAlign: "left",
              color: stockInk,
            }}
          >
            {openerWord.slice(splitAt)}
          </span>
          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                rightOpenerThumbs.length === 1 ? "1fr" : "1fr 1fr",
              gap: "4px",
            }}
          >
            {rightOpenerThumbs.map((p) => (
              <div
                key={p.id}
                style={{
                  aspectRatio: "4 / 3",
                  border: "2px solid #FAF8F3",
                  overflow: "hidden",
                }}
              >
                <MiniThumb src={p.thumbUrl || p.url} isIphone={Boolean(p.isIphone)} />
              </div>
            ))}
          </div>
        </div>
      </>
    );
  }

  if (spread.template === "quiet_spread") {
    return (
      <>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "14px",
          }}
        >
          {src(0) && (
            <div style={{ width: "74%", aspectRatio: "3 / 2", overflow: "hidden" }}>
              <MiniThumb src={src(0)} isIphone={Boolean(thumbs[0]?.isIphone)} />
            </div>
          )}
        </div>
        <div
          style={{
            padding: "10px",
            display: "flex",
            alignItems: "flex-end",
          }}
        >
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "4px", width: "100%" }}>
            {thumbs.slice(1, 4).map((p) => (
              <div key={p.id} style={{ aspectRatio: "3 / 2", overflow: "hidden" }}>
                <MiniThumb src={p.thumbUrl || p.url} isIphone={Boolean(p.isIphone)} />
              </div>
            ))}
          </div>
        </div>
      </>
    );
  }

  if (spread.template === "wrapped_index" && spread.wrappedVariant === "transit_timeline") {
    const transitTitle = (spread.chapterLabel || "DAY CLOCK").toUpperCase();
    return (
      <>
        {[0, 1].map((side) => (
          <div
            key={side}
            style={{
              padding: "6px 8px",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: "3px",
            }}
          >
            {side === 0 && (
              <span
                className="font-display"
                style={{
                  fontSize: "12px",
                  fontWeight: 800,
                  lineHeight: 0.9,
                  color: stockInk,
                }}
              >
                {transitTitle}
              </span>
            )}
            {[0, 1, 2].map((band) => {
              const p = thumbs[band * 3 + side];
              return (
                <div
                  key={band}
                  style={{
                    flex: 1,
                    borderTop: "1px solid rgba(16,33,49,0.22)",
                    display: "flex",
                    alignItems: "center",
                    gap: "4px",
                    paddingTop: "3px",
                  }}
                >
                  {p && (
                    <MiniThumb
                      src={p.thumbUrl || p.url}
                      isIphone={Boolean(p.isIphone)}
                      isDuotone={Boolean(duotoneClass)}
                      className={duotoneClass}
                      style={{
                        width: "34px",
                      }}
                    />
                  )}
                  <span
                    style={{
                      height: "2px",
                      flex: 1,
                      background: "rgba(16,33,49,0.22)",
                    }}
                  />
                </div>
              );
            })}
          </div>
        ))}
      </>
    );
  }

  // Default: duotone_month or wrapped_index (food_grid)
  const leftGallery =
    thumbs.length <= 4
      ? thumbs.slice(0, Math.max(1, Math.ceil(thumbs.length / 2)))
      : thumbs.slice(0, 2);
  const rightGallery =
    thumbs.length <= 4
      ? thumbs.slice(leftGallery.length)
      : thumbs.slice(2, 8);
  return (
    <>
      <div
        style={{
          padding: "8px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          gap: "6px",
        }}
      >
        <span
          className="font-display"
          style={{
            fontSize: "14px",
            fontWeight: 800,
            lineHeight: 0.95,
            color: stockInk,
          }}
        >
          {(spread.chapterLabel || "GALLERY").toUpperCase()}
        </span>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: leftGallery.length === 1 ? "1fr" : "1fr 1fr",
            gap: "4px",
            flex: 1,
          }}
        >
          {leftGallery.map((p) => (
            <div key={p.id} style={{ overflow: "hidden", border: "1.5px solid #FAF8F3" }}>
              <MiniThumb
                src={p.thumbUrl || p.url}
                isIphone={Boolean(p.isIphone)}
                isDuotone={Boolean(duotoneClass)}
                className={duotoneClass}
              />
            </div>
          ))}
        </div>
      </div>
      <div
        style={{
          padding: "8px",
          display: "grid",
          gridTemplateColumns:
            rightGallery.length <= 1
              ? "1fr"
              : rightGallery.length === 2
                ? "1fr 1fr"
                : "repeat(3, 1fr)",
          gap: "4px",
        }}
      >
        {rightGallery.map((p) => (
          <div key={p.id} style={{ overflow: "hidden", border: "1.5px solid #FAF8F3" }}>
            <MiniThumb src={p.thumbUrl || p.url} className={duotoneClass} />
          </div>
        ))}
      </div>
    </>
  );
}
