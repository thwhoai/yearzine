"use client";

import React, { useState } from "react";
import { EditableText } from "@/components/EditableText";
import type { PhotoAsset, SpreadPlan } from "@/lib/schema";
import { cleanCaptionText, dedupeDateRange, type SpreadTemplateProps } from "./types";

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
  if (
    !Number.isFinite(hour) ||
    !Number.isFinite(minute) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }
  return hour * 60 + minute;
}

function formatBandWindow(frames: PhotoAsset[], fallback: string): string {
  const times = frames.map((f) => f.timeStamp).filter((t): t is string => Boolean(t));
  if (times.length >= 2 && times[0] !== times[times.length - 1]) {
    return `${times[0]}–${times[times.length - 1]}`;
  }
  if (times.length >= 1) {
    return times[0];
  }
  return fallback;
}

function formatTransitKicker(spread: SpreadPlan, frameCount: number): string {
  const datePart = dedupeDateRange(spread.dateRangeLabel);
  const chapter = (spread.chapterLabel ?? "").trim();
  let headline = (spread.headline ?? "").trim();

  if (chapter && headline.toLowerCase().startsWith(chapter.toLowerCase())) {
    headline = headline
      .slice(chapter.length)
      .replace(/^[\s·—:-]+/, "")
      .trim();
  }

  if (datePart && headline) {
    const escapedDate = datePart.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    headline = headline
      .replace(new RegExp(`\\s*[·—-]?\\s*${escapedDate}\\s*`, "g"), " ")
      .replace(/^[\s·—:-]+|[\s·—:-]+$/g, "")
      .trim();
  }

  if (spread.dateRangeLabel) {
    const rawEscaped = spread.dateRangeLabel.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    headline = headline
      .replace(new RegExp(`\\s*[·—-]?\\s*${rawEscaped}\\s*`, "g"), " ")
      .replace(/^[\s·—:-]+|[\s·—:-]+$/g, "")
      .trim();
  }

  if (headline && datePart && headline.toLowerCase() !== datePart.toLowerCase()) {
    return `${headline} · ${datePart}`;
  }
  return datePart || headline || `${frameCount} frames`;
}

function groupTransitPhotos(photos: PhotoAsset[]): TransitBand[] {
  const capped = photos.slice(0, 9);
  const sortedEntries = capped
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
    });

  const validMinutes = sortedEntries
    .map((entry) => entry.minutes)
    .filter((m): m is number => m !== null);
  const spanMinutes =
    validMinutes.length >= 2 ? Math.max(...validMinutes) - Math.min(...validMinutes) : 0;
  const isFullDaySpan = spanMinutes >= 240;

  const sorted = sortedEntries.map((entry) => entry.photo);
  const count = sorted.length;
  const size1 = Math.ceil(count / 3);
  const size2 = Math.ceil((count - size1) / 2);

  const slice1 = sorted.slice(0, size1);
  const slice2 = sorted.slice(size1, size1 + size2);
  const slice3 = sorted.slice(size1 + size2);

  return [
    {
      id: "morning",
      title: isFullDaySpan ? "Morning departures" : "Early frames",
      windowLabel: formatBandWindow(slice1, isFullDaySpan ? "06:00–11:59" : "Part 01"),
      progressLeft: "0%",
      progressWidth: "33.3%",
      frames: slice1,
    },
    {
      id: "afternoon",
      title: isFullDaySpan ? "Midday crossings" : "Middle frames",
      windowLabel: formatBandWindow(slice2, isFullDaySpan ? "12:00–17:59" : "Part 02"),
      progressLeft: "33.3%",
      progressWidth: "33.4%",
      frames: slice2,
    },
    {
      id: "night",
      title: isFullDaySpan ? "Late arrivals" : "Later frames",
      windowLabel: formatBandWindow(slice3, isFullDaySpan ? "18:00–23:59" : "Part 03"),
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
  const [failedIds, setFailedIds] = useState<Record<string, boolean>>({});

  const photos = spread.photoIds
    .map((id) => photosById[id])
    .filter((p): p is PhotoAsset => Boolean(p));

  const pageStart = spread.pageNumberStart ?? 9;
  const leftFolio = `p. ${String(pageStart).padStart(2, "0")}`;
  const rightFolio = `p. ${String(pageStart + 1).padStart(2, "0")}`;

  const markFailed = (photoId: string) => {
    setFailedIds((prev) => (prev[photoId] ? prev : { ...prev, [photoId]: true }));
  };

  const commitCaption = (photoId: string, caption: string) => {
    onUpdateSpread?.(spread.id, { captionUpdate: { photoId, caption } });
  };

  const renderImgOrFallback = (photo: PhotoAsset, altText: string) => {
    if (failedIds[photo.id]) {
      return (
        <div
          className="font-mono"
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "#efeae0",
            color: "#575248",
            fontSize: "12px",
            padding: "8px",
            textAlign: "center",
          }}
        >
          Plate unavailable
        </div>
      );
    }
    const objectPosition =
      spread.focalPoints?.[photo.id] ??
      (photo.aspectRatio && photo.aspectRatio < 0.9 ? "50% 28%" : "50% 50%");
    return (
      <img
        src={photo.url}
        alt={altText}
        data-iphone={photo.isIphone ? "true" : "false"}
        onError={() => markFailed(photo.id)}
        style={{
          display: "block",
          width: "100%",
          height: "100%",
          objectFit: "cover",
          objectPosition,
        }}
      />
    );
  };

  if (spread.wrappedVariant === "transit_timeline") {
    const bands = groupTransitPhotos(photos);
    const multiDay = new Set(photos.map((p) => p.dateStamp).filter(Boolean)).size > 1;
    const isLightBg = spread.chapterColor === "sky" || spread.chapterColor === "paper";
    const headerBg = isLightBg ? "#132238" : "rgba(20, 20, 19, 0.18)";
    const headerInk = isLightBg ? "#f5f2ea" : "var(--ch-ink, #141413)";
    const headerMuted = isLightBg ? "#b5c4d8" : "var(--ch-muted, #575248)";
    const bandRule = isLightBg ? "#132238" : "var(--ch-rule, #d8d0c1)";
    const kickerText = formatTransitKicker(spread, photos.length);
    const citiesLabel = Array.from(
      new Set(photos.map((p) => p.locationLabel).filter(Boolean)),
    )
      .slice(0, 3)
      .join(" · ");
    const dateRangeClean = dedupeDateRange(spread.dateRangeLabel);
    const rightHeaderSub =
      spread.subheadline?.trim() || `${Math.min(photos.length, 9)} frames`;
    const rightHeaderKicker =
      citiesLabel ||
      (dateRangeClean && dateRangeClean !== kickerText ? dateRangeClean : "") ||
      (rightHeaderSub !== `${photos.length} frames` ? `${photos.length} frames` : issue.title);

    const renderFrameFigcaption = (frame: PhotoAsset) => {
      const timeLabel = multiDay
        ? [frame.dateStamp, frame.timeStamp].filter(Boolean).join(" · ")
        : frame.timeStamp || frame.dateStamp || "";
      const cityLabel = frame.locationLabel ?? "";
      const desc = cleanCaptionText(spread.captions[frame.id], frame);

      return (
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
          {(timeLabel || cityLabel) && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "8px",
                whiteSpace: "nowrap",
              }}
            >
              {timeLabel ? (
                <span style={{ fontWeight: 500, color: "var(--ch-ink)" }}>{timeLabel}</span>
              ) : (
                <span />
              )}
              {cityLabel && <span style={{ color: "var(--ch-muted)" }}>{cityLabel}</span>}
            </div>
          )}
          {(desc || editable) && (
            <EditableText
              as="span"
              value={desc}
              placeholder="Add caption…"
              editable={editable}
              onCommit={(val) => commitCaption(frame.id, val)}
              style={{
                color: "var(--ch-ink)",
                fontSize: "12px",
                lineHeight: 1.25,
              }}
            />
          )}
        </figcaption>
      );
    };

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
                {kickerText}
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
                        {renderImgOrFallback(
                          first,
                          cleanCaptionText(spread.captions[first.id], first) || first.fileName,
                        )}
                      </div>
                      {renderFrameFigcaption(first)}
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
              {rightHeaderKicker && (
                <div className="font-mono" style={{ fontSize: "12px", color: headerMuted }}>
                  {rightHeaderKicker}
                </div>
              )}
              <EditableText
                as="p"
                value={rightHeaderSub}
                editable={editable}
                onCommit={(subheadline) => onUpdateSpread?.(spread.id, { subheadline })}
                style={{
                  margin: rightHeaderKicker ? "4px 0 0" : 0,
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
                  {rightFrames.map((frame) => (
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
                        {renderImgOrFallback(
                          frame,
                          cleanCaptionText(spread.captions[frame.id], frame) || frame.fileName,
                        )}
                      </div>
                      {renderFrameFigcaption(frame)}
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

  // Default: "food_grid" (Tokyo Mook "Tasties" / "Index" catalog)
  const catalogPhotos = photos.slice(0, 9);
  const splitIdx =
    catalogPhotos.length <= 4 ? Math.ceil(catalogPhotos.length / 2) : 3;
  const leftPhotos = catalogPhotos.slice(0, splitIdx);
  const rightPhotos = catalogPhotos.slice(splitIdx);
  const dateHeader = dedupeDateRange(spread.dateRangeLabel) || String(issue.year);

  const rightGridCols =
    rightPhotos.length <= 1 ? "1fr" : "repeat(2, minmax(0, 1fr))";
  const rightGridRows =
    rightPhotos.length <= 2
      ? "1fr"
      : rightPhotos.length <= 4
        ? "repeat(2, minmax(0, 1fr))"
        : "repeat(3, minmax(0, 1fr))";

  return (
    <>
      {/* Left Page — Catalog Header + Proof Frames + 2-Column Legend */}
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
            <span>{dateHeader}</span>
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
              value={spread.headline ?? `${catalogPhotos.length} plates worth keeping`}
              editable={editable}
              onCommit={(headline) => onUpdateSpread?.(spread.id, { headline })}
              style={{
                margin: "6px 0 0",
                fontSize: "14px",
                fontWeight: 600,
                color: "var(--ch-ink)",
              }}
            />
          </div>
        </div>

        {/* Left Page Proof Frames */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${Math.max(1, leftPhotos.length)}, minmax(0, 1fr))`,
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
              {renderImgOrFallback(
                photo,
                cleanCaptionText(spread.captions[photo.id], photo) || photo.fileName,
              )}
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

        {/* 2-Column Numbered Legend (read-only EXIF outside EditableText) */}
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
            {catalogPhotos.map((photo, idx) => {
              const exifPart = [photo.dateStamp, photo.locationLabel].filter(Boolean).join(" · ");
              const cleanDesc = cleanCaptionText(spread.captions[photo.id], photo);
              return (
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
                  <div
                    style={{
                      minWidth: 0,
                      color: "var(--ch-ink)",
                      overflowWrap: "break-word",
                      wordBreak: "normal",
                    }}
                  >
                    {exifPart && (
                      <span className="font-mono" style={{ color: "var(--ch-muted)" }}>
                        {exifPart}
                        {cleanDesc || editable ? " — " : ""}
                      </span>
                    )}
                    {(cleanDesc || editable) && (
                      <EditableText
                        as="span"
                        value={cleanDesc}
                        placeholder="Add caption…"
                        editable={editable}
                        onCommit={(val) => commitCaption(photo.id, val)}
                        style={{ color: "var(--ch-ink)" }}
                      />
                    )}
                  </div>
                </div>
              );
            })}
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

      {/* Right Page — Square Catalog Grid */}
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
            {rightPhotos.length > 0
              ? `Plates (${String(leftPhotos.length + 1).padStart(2, "0")})–(${String(catalogPhotos.length).padStart(2, "0")})`
              : "Catalog index"}
          </span>
          <span>{rightFolio}</span>
        </div>

        <div
          style={{
            marginTop: "10px",
            flex: 1,
            minHeight: 0,
            display: "grid",
            gridTemplateColumns: rightGridCols,
            gridTemplateRows: rightGridRows,
            gap: "10px",
          }}
        >
          {rightPhotos.map((photo, idx) => {
            const plateNum = leftPhotos.length + idx + 1;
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
                {renderImgOrFallback(
                  photo,
                  cleanCaptionText(spread.captions[photo.id], photo) || photo.fileName,
                )}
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
