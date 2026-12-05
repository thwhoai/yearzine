"use client";

import React from "react";
import { EditableText } from "@/components/EditableText";
import type { PhotoAsset, SpreadPlan } from "@/lib/schema";
import type { SpreadTemplateProps } from "./types";

function getCaption(spread: SpreadPlan, photo: PhotoAsset, index: number): string {
  return (
    spread.captions[photo.id] ||
    photo.locationLabel ||
    `Frame ${String(index + 1).padStart(2, "0")}`
  );
}

function getTransitDescription(spread: SpreadPlan, photo: PhotoAsset, index: number): string {
  const raw = getCaption(spread, photo, index);
  // Strip redundant "DD/MM/YY · HH:mm · City — " prefix when date/time/city already appear above.
  const stripped = raw.replace(/^\d{2}\/\d{2}\/\d{2}\s*·\s*\d{2}:\d{2}\s*·\s*[^—]+—\s*/, "");
  return stripped || raw;
}

interface TransitBand {
  id: "morning" | "afternoon" | "night";
  title: string;
  windowLabel: string;
  progressLeft: string;
  progressWidth: string;
  frames: PhotoAsset[];
}

function parseMinutes(timeStamp: string | null): number | null {
  if (!timeStamp) return null;
  const match = /^(\d{1,2}):(\d{2})/.exec(timeStamp.trim());
  if (!match) return null;
  const hour = Number.parseInt(match[1], 10);
  const minute = Number.parseInt(match[2], 10);
  if (!Number.isFinite(hour) || !Number.isFinite(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null;
  }
  return hour * 60 + minute;
}

function formatBandWindow(frames: PhotoAsset[], fallback: string): string {
  const times = frames.map((f) => f.timeStamp).filter((t): t is string => Boolean(t));
  if (times.length >= 2) {
    return `${times[0]}–${times[times.length - 1]}`;
  }
  if (times.length === 1) {
    return times[0];
  }
  return fallback;
}

function groupTransitPhotos(photos: PhotoAsset[]): TransitBand[] {
  const capped = photos.slice(0, 9);
  const sorted = capped
    .map((photo, originalIndex) => ({
      photo,
      originalIndex,
      minutes: parseMinutes(photo.timeStamp),
    }))
    .sort((a, b) => {
      if (a.minutes !== null && b.minutes !== null) {
        return a.minutes - b.minutes || a.originalIndex - b.originalIndex;
      }
      if (a.minutes !== null) return -1;
      if (b.minutes !== null) return 1;
      return a.originalIndex - b.originalIndex;
    })
    .map((entry) => entry.photo);

  const count = sorted.length;
  const size1 = Math.ceil(count / 3);
  const size2 = Math.ceil((count - size1) / 2);

  const slice1 = sorted.slice(0, size1);
  const slice2 = sorted.slice(size1, size1 + size2);
  const slice3 = sorted.slice(size1 + size2);

  return [
    {
      id: "morning",
      title: "Morning departures",
      windowLabel: formatBandWindow(slice1, "06:00–11:59"),
      progressLeft: "0%",
      progressWidth: "33.3%",
      frames: slice1,
    },
    {
      id: "afternoon",
      title: "Midday crossings",
      windowLabel: formatBandWindow(slice2, "12:00–17:59"),
      progressLeft: "33.3%",
      progressWidth: "33.4%",
      frames: slice2,
    },
    {
      id: "night",
      title: "Late arrivals",
      windowLabel: formatBandWindow(slice3, "18:00–23:59"),
      progressLeft: "66.7%",
      progressWidth: "33.3%",
      frames: slice3,
    },
  ];
}

export function WrappedIndexSpread({
  issue,
  spread,
  photosById,
  editable = false,
  onUpdateSpread,
}: SpreadTemplateProps) {
  const photos = spread.photoIds
    .map((id) => photosById[id])
    .filter((p): p is PhotoAsset => Boolean(p));

  const pageStart = spread.pageNumberStart ?? 9;
  const leftFolio = `p. ${String(pageStart).padStart(2, "0")}`;
  const rightFolio = `p. ${String(pageStart + 1).padStart(2, "0")}`;

  const commitCaption = (photoId: string, caption: string) => {
    onUpdateSpread?.(spread.id, { captionUpdate: { photoId, caption } });
  };

  if (spread.wrappedVariant === "transit_timeline") {
    const bands = groupTransitPhotos(photos);
    const isLightBg = spread.chapterColor === "sky" || spread.chapterColor === "paper";
    const headerBg = isLightBg ? "#132238" : "rgba(20, 20, 19, 0.18)";
    const headerInk = isLightBg ? "#f5f2ea" : "var(--ch-ink, #141413)";
    const headerMuted = isLightBg ? "#b5c4d8" : "var(--ch-muted, #575248)";
    const bandRule = isLightBg ? "#132238" : "var(--ch-rule, #d8d0c1)";

    return (
      <>
        {/* Left Page — Day Clock Index + Lead Frame per Band */}
        <div
          className="yz-page yz-page-left"
          style={{
            display: "flex",
            flexDirection: "column",
            fontStyle: "normal",
          }}
        >
          <header
            style={{
              background: headerBg,
              color: headerInk,
              padding: "14px 22px 12px 28px",
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "space-between",
              borderBottom: `1px solid ${bandRule}`,
              flexShrink: 0,
            }}
          >
            <div>
              <div className="font-mono" style={{ fontSize: "12px", color: headerMuted }}>
                <EditableText
                  as="span"
                  value={spread.headline ?? "Departures & Crossings · 07:48–21:18"}
                  editable={editable}
                  onCommit={(headline) => onUpdateSpread?.(spread.id, { headline })}
                />
                {spread.dateRangeLabel ? ` · ${spread.dateRangeLabel}` : ""}
              </div>
              <EditableText
                as="h1"
                className="font-display"
                value={spread.chapterLabel ?? "Day Clock"}
                editable={editable}
                onCommit={(chapterLabel) => onUpdateSpread?.(spread.id, { chapterLabel })}
                style={{
                  margin: "4px 0 0",
                  fontSize: "34px",
                  fontWeight: 800,
                  fontStyle: "normal",
                  lineHeight: 0.88,
                  letterSpacing: "-0.015em",
                  textTransform: "uppercase",
                  color: headerInk,
                }}
              />
            </div>
            <span className="font-mono" style={{ fontSize: "12px", color: headerMuted, flexShrink: 0 }}>
              {leftFolio}
            </span>
          </header>

          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: "grid",
              gridTemplateRows: "repeat(3, minmax(0, 1fr))",
            }}
          >
            {bands.map((band, bandIdx) => {
              const first = band.frames[0];
              return (
                <div
                  key={band.id}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "0.86fr 1.14fr",
                    gap: "14px",
                    padding: "10px 20px 10px 28px",
                    borderBottom: bandIdx < 2 ? `1px solid ${bandRule}` : "none",
                    alignItems: "stretch",
                    minHeight: 0,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      paddingRight: "12px",
                      borderRight: "1px solid var(--ch-rule, rgba(19, 34, 56, 0.25))",
                    }}
                  >
                    <div>
                      <div
                        className="font-mono"
                        style={{
                          fontSize: "12px",
                          fontWeight: 500,
                          color: "var(--ch-ink)",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {band.windowLabel}
                      </div>
                      <h2
                        className="font-display"
                        style={{
                          margin: "4px 0 0",
                          fontSize: "21px",
                          fontWeight: 800,
                          fontStyle: "normal",
                          lineHeight: 0.98,
                          color: "var(--ch-ink)",
                        }}
                      >
                        {band.title}
                      </h2>
                    </div>

                    <div>
                      <div
                        aria-hidden="true"
                        style={{
                          position: "relative",
                          width: "100%",
                          height: "4px",
                          background: "rgba(19, 34, 56, 0.18)",
                          marginBottom: "6px",
                        }}
                      >
                        <div
                          style={{
                            position: "absolute",
                            left: band.progressLeft,
                            width: band.progressWidth,
                            top: 0,
                            bottom: 0,
                            background: "var(--ch-ink)",
                          }}
                        />
                      </div>
                      <div className="font-mono" style={{ fontSize: "12px", color: "var(--ch-muted)" }}>
                        {band.frames.length} {band.frames.length === 1 ? "frame" : "frames"}
                      </div>
                    </div>
                  </div>

                  {first ? (
                    <figure
                      style={{
                        margin: 0,
                        display: "flex",
                        flexDirection: "column",
                        gap: "4px",
                        minHeight: 0,
                        minWidth: 0,
                      }}
                    >
                      <div
                        style={{
                          flex: 1,
                          minHeight: 0,
                          overflow: "hidden",
                          border: "1px solid var(--ch-rule, rgba(19,34,56,0.28))",
                        }}
                      >
                        <img
                          src={first.url}
                          alt={getCaption(spread, first, 0)}
                          style={{
                            display: "block",
                            width: "100%",
                            height: "100%",
                            objectFit: "cover",
                          }}
                        />
                      </div>
                      <figcaption
                        className="font-mono"
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: "2px",
                          fontSize: "12px",
                          lineHeight: 1.25,
                          flexShrink: 0,
                          minWidth: 0,
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "8px",
                            whiteSpace: "nowrap",
                          }}
                        >
                          <span style={{ fontWeight: 500, color: "var(--ch-ink)" }}>
                            {[first.dateStamp, first.timeStamp].filter(Boolean).join(" · ") || "—"}
                          </span>
                          <span style={{ color: "var(--ch-muted)" }}>
                            {first.locationLabel ?? "Transit"}
                          </span>
                        </div>
                        <EditableText
                          as="span"
                          value={getTransitDescription(spread, first, 0)}
                          editable={editable}
                          onCommit={(val) => commitCaption(first.id, val)}
                          style={{
                            color: "var(--ch-ink)",
                            fontSize: "12px",
                            lineHeight: 1.25,
                          }}
                        />
                      </figcaption>
                    </figure>
                  ) : (
                    <div
                      className="font-mono"
                      style={{
                        display: "flex",
                        alignItems: "center",
                        fontSize: "12px",
                        color: "var(--ch-muted)",
                      }}
                    >
                      Quiet interval
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Page — Remaining Frames Across the 3 Bands */}
        <div
          className="yz-page yz-page-right"
          style={{
            display: "flex",
            flexDirection: "column",
            fontStyle: "normal",
          }}
        >
          <header
            style={{
              background: headerBg,
              color: headerInk,
              padding: "14px 28px 12px 22px",
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "space-between",
              borderBottom: `1px solid ${bandRule}`,
              flexShrink: 0,
            }}
          >
            <div>
              <div className="font-mono" style={{ fontSize: "12px", color: headerMuted }}>
                Chronological transit log
              </div>
              <EditableText
                as="p"
                value={
                  spread.subheadline ??
                  `${Math.min(photos.length, 9)} frames sequenced by capture hour`
                }
                editable={editable}
                onCommit={(subheadline) => onUpdateSpread?.(spread.id, { subheadline })}
                style={{
                  margin: "4px 0 0",
                  fontSize: "14px",
                  fontWeight: 500,
                  color: headerInk,
                }}
              />
            </div>
            <span className="font-mono" style={{ fontSize: "12px", color: headerMuted, flexShrink: 0 }}>
              {rightFolio}
            </span>
          </header>

          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: "grid",
              gridTemplateRows: "repeat(3, minmax(0, 1fr))",
            }}
          >
            {bands.map((band, bandIdx) => {
              const rightFrames = band.frames.slice(1, 3);
              return (
                <div
                  key={band.id}
                  style={{
                    display: "grid",
                    gridTemplateColumns: rightFrames.length === 1 ? "1fr" : "1fr 1fr",
                    gap: "14px",
                    padding: "10px 28px 10px 20px",
                    borderBottom: bandIdx < 2 ? `1px solid ${bandRule}` : "none",
                    minHeight: 0,
                  }}
                >
                  {rightFrames.map((frame, fIdx) => (
                    <figure
                      key={frame.id}
                      style={{
                        margin: 0,
                        display: "flex",
                        flexDirection: "column",
                        gap: "4px",
                        minHeight: 0,
                        minWidth: 0,
                      }}
                    >
                      <div
                        style={{
                          flex: 1,
                          minHeight: 0,
                          overflow: "hidden",
                          border: "1px solid var(--ch-rule, rgba(19,34,56,0.28))",
                        }}
                      >
                        <img
                          src={frame.url}
                          alt={getCaption(spread, frame, fIdx + 1)}
                          style={{
                            display: "block",
                            width: "100%",
                            height: "100%",
                            objectFit: "cover",
                          }}
                        />
                      </div>
                      <figcaption
                        className="font-mono"
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: "2px",
                          fontSize: "12px",
                          lineHeight: 1.25,
                          flexShrink: 0,
                          minWidth: 0,
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "8px",
                            whiteSpace: "nowrap",
                          }}
                        >
                          <span style={{ fontWeight: 500, color: "var(--ch-ink)" }}>
                            {[frame.dateStamp, frame.timeStamp].filter(Boolean).join(" · ") || "—"}
                          </span>
                          <span style={{ color: "var(--ch-muted)" }}>
                            {frame.locationLabel ?? "Transit"}
                          </span>
                        </div>
                        <EditableText
                          as="span"
                          value={getTransitDescription(spread, frame, fIdx + 1)}
                          editable={editable}
                          onCommit={(val) => commitCaption(frame.id, val)}
                          style={{
                            color: "var(--ch-ink)",
                            fontSize: "12px",
                            lineHeight: 1.25,
                          }}
                        />
                      </figcaption>
                    </figure>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      </>
    );
  }

  // Default: "food_grid" (Tokyo Mook "Tasties" catalog) or "people_credits"
  const catalogPhotos = photos.slice(0, 9);
  const leftPhotos = catalogPhotos.slice(0, 3);
  const rightPhotos = catalogPhotos.slice(3, 9);

  return (
    <>
      {/* Left Page — Tasties Header + 3 Proof Frames + 2-Column Legend (01)-(09) */}
      <div
        className="yz-page yz-page-left"
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "18px 22px 16px 26px",
          fontStyle: "normal",
        }}
      >
        <div style={{ flexShrink: 0 }}>
          <div
            className="font-mono"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              paddingBottom: "5px",
              borderBottom: "1px solid var(--ch-rule)",
              fontSize: "12px",
              color: "var(--ch-muted)",
            }}
          >
            <span>{issue.title} · Visual catalog</span>
            <span>{spread.dateRangeLabel ?? String(issue.year)}</span>
          </div>

          <div style={{ marginTop: "8px" }}>
            <EditableText
              as="h1"
              className="font-display"
              value={spread.chapterLabel ?? "Tasties"}
              editable={editable}
              onCommit={(chapterLabel) => onUpdateSpread?.(spread.id, { chapterLabel })}
              style={{
                margin: 0,
                fontSize: "48px",
                fontWeight: 800,
                fontStyle: "normal",
                lineHeight: 0.86,
                letterSpacing: "-0.02em",
                textTransform: "uppercase",
                color: "var(--ch-ink)",
              }}
            />
            <EditableText
              as="p"
              value={spread.headline ?? "Nine meals worth keeping · 2026"}
              editable={editable}
              onCommit={(headline) => onUpdateSpread?.(spread.id, { headline })}
              style={{
                margin: "5px 0 0",
                fontSize: "14px",
                fontWeight: 600,
                color: "var(--ch-ink)",
              }}
            />
          </div>
        </div>

        {/* Row of 3 Square Frames (01)–(03) */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
            gap: "10px",
            margin: "10px 0",
            flexShrink: 0,
          }}
        >
          {leftPhotos.map((photo, idx) => (
            <div
              key={photo.id}
              style={{
                position: "relative",
                aspectRatio: "1 / 1",
                border: "4px solid #faf8f3",
                boxShadow: "0 2px 6px rgba(22, 21, 19, 0.14)",
                overflow: "hidden",
                background: "#e9e4d8",
              }}
            >
              <img
                src={photo.url}
                alt={getCaption(spread, photo, idx)}
                style={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }}
              />
              <span
                className="font-mono"
                style={{
                  position: "absolute",
                  top: "4px",
                  left: "4px",
                  background: "#faf8f3",
                  color: "#141413",
                  fontSize: "12px",
                  fontWeight: 500,
                  lineHeight: 1,
                  padding: "2px 4px",
                }}
              >
                ({String(idx + 1).padStart(2, "0")})
              </span>
            </div>
          ))}
        </div>

        {/* 2-Column Numbered Legend (01)–(09) with clean multi-line wrap */}
        <div
          style={{
            borderTop: "1px solid var(--ch-rule)",
            paddingTop: "8px",
            flexShrink: 0,
          }}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "6px 12px",
              fontSize: "12px",
              lineHeight: 1.3,
            }}
          >
            {catalogPhotos.map((photo, idx) => (
              <div
                key={photo.id}
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: "6px",
                  minWidth: 0,
                }}
              >
                <span
                  className="font-mono"
                  style={{
                    fontSize: "12px",
                    fontWeight: 500,
                    color: "var(--ch-ink)",
                    flexShrink: 0,
                  }}
                >
                  ({String(idx + 1).padStart(2, "0")})
                </span>
                <EditableText
                  as="span"
                  value={getCaption(spread, photo, idx)}
                  editable={editable}
                  onCommit={(val) => commitCaption(photo.id, val)}
                  style={{
                    color: "var(--ch-ink)",
                    overflowWrap: "break-word",
                    wordBreak: "normal",
                  }}
                />
              </div>
            ))}
          </div>

          <div
            className="font-mono"
            style={{
              marginTop: "8px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: "12px",
              color: "var(--ch-muted)",
            }}
          >
            <span>{leftFolio}</span>
            <span>{catalogPhotos.length} plates</span>
          </div>
        </div>
      </div>

      {/* Right Page — Tight 3x2 Square Grid (04)–(09) */}
      <div
        className="yz-page yz-page-right"
        style={{
          display: "flex",
          flexDirection: "column",
          padding: "18px 26px 16px 22px",
          fontStyle: "normal",
        }}
      >
        <div
          className="font-mono"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            paddingBottom: "5px",
            borderBottom: "1px solid var(--ch-rule)",
            fontSize: "12px",
            color: "var(--ch-muted)",
            flexShrink: 0,
          }}
        >
          <span>
            Plates ({String(Math.min(4, catalogPhotos.length)).padStart(2, "0")})–(
            {String(catalogPhotos.length).padStart(2, "0")})
          </span>
          <span>{rightFolio}</span>
        </div>

        <div
          style={{
            marginTop: "10px",
            flex: 1,
            minHeight: 0,
            display: "grid",
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            gridTemplateRows: "repeat(3, minmax(0, 1fr))",
            gap: "10px",
          }}
        >
          {rightPhotos.map((photo, idx) => {
            const plateNum = idx + 4;
            return (
              <div
                key={photo.id}
                style={{
                  position: "relative",
                  width: "100%",
                  height: "100%",
                  minHeight: 0,
                  border: "4px solid #faf8f3",
                  boxShadow: "0 2px 6px rgba(22, 21, 19, 0.14)",
                  overflow: "hidden",
                  background: "#e9e4d8",
                }}
              >
                <img
                  src={photo.url}
                  alt={getCaption(spread, photo, plateNum - 1)}
                  style={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }}
                />
                <span
                  className="font-mono"
                  style={{
                    position: "absolute",
                    top: "6px",
                    left: "6px",
                    background: "#faf8f3",
                    color: "#141413",
                    fontSize: "12px",
                    fontWeight: 500,
                    lineHeight: 1,
                    padding: "3px 5px",
                  }}
                >
                  ({String(plateNum).padStart(2, "0")})
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
