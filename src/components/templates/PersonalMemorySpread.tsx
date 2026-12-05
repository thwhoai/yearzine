"use client";

import React from "react";
import { EditableText } from "@/components/EditableText";
import type { PhotoAsset } from "@/lib/schema";
import {
  cleanCaptionText,
  dedupeDateRange,
  type SpreadTemplateProps,
} from "./types";

function formatPageNumber(num: number): string {
  return `p. ${String(num).padStart(2, "0")}`;
}

function buildExifLine(photo: PhotoAsset | undefined): string {
  if (!photo) return "Archival plate";
  const parts = [photo.dateStamp, photo.timeStamp, photo.locationLabel].filter(
    (part): part is string => Boolean(part && part.trim())
  );
  return parts.length > 0 ? parts.join(" · ") : photo.fileName;
}

function buildSupportingCaption(
  photo: PhotoAsset | undefined,
  existing: string | undefined,
  figIndex: number
): string {
  const cleaned = cleanCaptionText(existing, photo);
  if (cleaned) {
    return `Fig. 0${figIndex} · ${cleaned}`;
  }
  const detail = [photo?.timeStamp, photo?.locationLabel]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(" · ");
  return detail
    ? `Fig. 0${figIndex} · ${detail}`
    : `Fig. 0${figIndex} · Detail plate`;
}

export function PersonalMemorySpread({
  spread,
  photosById,
  editable = false,
  onUpdateSpread,
}: SpreadTemplateProps) {
  const startPage = spread.pageNumberStart ?? 5;
  const heroId = spread.photoIds[0];
  const heroPhoto = heroId ? photosById[heroId] : undefined;
  const insetIds = spread.photoIds.slice(1, 3);

  const heroCity = heroPhoto?.locationLabel?.trim().toLowerCase();
  const filteredVibeTags = spread.vibeTags.filter((tag) => {
    const t = tag.trim();
    if (!t) return false;
    if (heroCity && t.toLowerCase() === heroCity) return false;
    return true;
  });
  const vibeLine =
    filteredVibeTags.length > 0
      ? filteredVibeTags.join(" · ")
      : "Unhurried · Night steam";

  const chapterEdgeLabel = spread.chapterLabel || "Chapter 02 · Late summer";
  const headlineText = spread.headline || "Corner Table After Rain · 14/08/26";
  const cleanDateRange = dedupeDateRange(spread.dateRangeLabel);
  const showDateRange =
    Boolean(cleanDateRange) &&
    !headlineText.includes(cleanDateRange) &&
    !(heroPhoto?.dateStamp && headlineText.includes(heroPhoto.dateStamp));

  const subhead = spread.subheadline?.trim();
  const footerLabel =
    subhead && subhead.toLowerCase() !== heroCity ? subhead : "Chapter notes";

  const noteText =
    spread.note ||
    "Twenty minutes after the downpour cleared, the room still held the warmth of hanging lamps and timber tables while the street cooled outside.";

  const leftFolio = formatPageNumber(startPage);
  const rightFolio = formatPageNumber(startPage + 1);
  const exifStamp = buildExifLine(heroPhoto);

  return (
    <>
      {/* Left Page: 100% full-bleed hero extending 22% across spine */}
      <div
        className="yz-page yz-page-left"
        style={{
          position: "relative",
          overflow: "hidden",
          background: "#1b1a17",
        }}
      >
        {heroPhoto ? (
          <img
            src={heroPhoto.url}
            alt={spread.captions[heroPhoto.id] || headlineText}
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              left: 0,
              width: "122%",
              maxWidth: "none",
              height: "100%",
              objectFit: "cover",
              objectPosition: "center center",
              display: "block",
            }}
          />
        ) : (
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: "#ebe4d6",
            }}
          />
        )}

        {/* Legibility gradient scrim along bottom edge */}
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: "92px",
            background:
              "linear-gradient(to top, rgba(20, 20, 19, 0.56) 0%, rgba(20, 20, 19, 0) 100%)",
            pointerEvents: "none",
          }}
        />

        <div
          className="font-mono"
          style={{
            position: "absolute",
            left: "28px",
            right: "28px",
            bottom: "20px",
            display: "flex",
            alignItems: "baseline",
            justifyContent: "space-between",
            gap: "12px",
            fontSize: "12px",
            lineHeight: 1.3,
            color: "#faf8f3",
            textShadow: "0 1px 3px rgba(16, 15, 13, 0.65)",
            zIndex: 2,
          }}
        >
          <span>{leftFolio}</span>
          <span>{exifStamp}</span>
        </div>
      </div>

      {/* Right Page: 22% seamless hero continuation + 78% uncoated editorial column */}
      <div
        className="yz-page yz-page-right"
        style={{
          position: "relative",
          overflow: "hidden",
          background: "var(--ch-bg, #faf8f3)",
          color: "var(--ch-ink, #141413)",
        }}
      >
        {/* 22% cross-spine continuation strip */}
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: 0,
            width: "22%",
            overflow: "hidden",
            background: "#1b1a17",
          }}
        >
          {heroPhoto ? (
            <img
              src={heroPhoto.url}
              alt=""
              style={{
                position: "absolute",
                top: 0,
                bottom: 0,
                left: "-454.545%",
                width: "554.545%",
                maxWidth: "none",
                height: "100%",
                objectFit: "cover",
                objectPosition: "center center",
                display: "block",
              }}
            />
          ) : null}
        </div>

        {/* Remaining 78% editorial paper zone */}
        <div
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            width: "78%",
            background: "var(--ch-bg, #faf8f3)",
            padding: "32px 44px 20px 26px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: "14px",
          }}
        >
          {/* 90-degree rotated outer-edge chapter folio */}
          <div
            className="font-mono"
            style={{
              position: "absolute",
              top: "32px",
              right: "14px",
              writingMode: "vertical-rl",
              fontSize: "12px",
              lineHeight: 1.2,
              letterSpacing: "0.04em",
              color: "var(--ch-muted, #575248)",
              whiteSpace: "nowrap",
              fontStyle: "normal",
            }}
          >
            <EditableText
              value={chapterEdgeLabel}
              editable={editable}
              onCommit={(val) =>
                onUpdateSpread?.(spread.id, { chapterLabel: val })
              }
            />
          </div>

          {/* Headline + date range + vibe line */}
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            <h2
              style={{
                margin: 0,
                fontFamily: "var(--font-serif), Georgia, serif",
                fontStyle: "normal",
                fontWeight: 400,
                fontSize: "clamp(21px, 2vw, 28px)",
                lineHeight: 1.14,
                letterSpacing: "-0.015em",
                color: "var(--ch-ink, #141413)",
              }}
            >
              <EditableText
                value={headlineText}
                editable={editable}
                onCommit={(val) =>
                  onUpdateSpread?.(spread.id, { headline: val })
                }
              />
            </h2>

            {showDateRange ? (
              <div
                className="font-mono"
                style={{
                  fontSize: "12px",
                  lineHeight: 1.3,
                  color: "var(--ch-muted, #575248)",
                }}
              >
                {cleanDateRange}
              </div>
            ) : null}

            <div
              className="font-mono"
              style={{
                borderTop: "1px solid var(--ch-rule, #d8d0c1)",
                borderBottom: "1px solid var(--ch-rule, #d8d0c1)",
                padding: "7px 0",
                fontSize: "12px",
                lineHeight: 1.35,
                color: "var(--ch-muted, #575248)",
                fontStyle: "normal",
              }}
            >
              {vibeLine}
            </div>
          </div>

          {/* 1-2 inset supporting plates with 4px proof border */}
          {insetIds.length > 0 ? (
            <div
              style={{
                display: "grid",
                gridTemplateColumns:
                  insetIds.length === 1
                    ? "minmax(0, 168px)"
                    : "repeat(2, minmax(0, 1fr))",
                gap: "14px",
                alignItems: "start",
              }}
            >
              {insetIds.map((pid, idx) => {
                const insetPhoto = photosById[pid];
                const caption = buildSupportingCaption(
                  insetPhoto,
                  spread.captions[pid],
                  idx + 2
                );
                return (
                  <figure
                    key={pid}
                    style={{
                      margin: 0,
                      display: "flex",
                      flexDirection: "column",
                      gap: "6px",
                    }}
                  >
                    <div
                      style={{
                        width: "100%",
                        aspectRatio: insetIds.length === 1 ? "4 / 5" : "1 / 1",
                        overflow: "hidden",
                        border: "4px solid #faf8f3",
                        boxShadow: "0 1px 4px rgba(22, 21, 19, 0.12)",
                        background: "#eae4d6",
                      }}
                    >
                      {insetPhoto ? (
                        <img
                          src={insetPhoto.url}
                          alt={caption}
                          style={{
                            width: "100%",
                            height: "100%",
                            objectFit: "cover",
                            display: "block",
                          }}
                        />
                      ) : null}
                    </div>
                    <figcaption
                      className="font-mono"
                      style={{
                        fontSize: "12px",
                        lineHeight: 1.35,
                        color: "var(--ch-muted, #575248)",
                        fontStyle: "normal",
                      }}
                    >
                      <EditableText
                        value={caption}
                        editable={editable}
                        onCommit={(val) =>
                          onUpdateSpread?.(spread.id, {
                            captionUpdate: { photoId: pid, caption: val },
                          })
                        }
                      />
                    </figcaption>
                  </figure>
                );
              })}
            </div>
          ) : null}

          {/* Grounded editor's note + bottom folio */}
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <p
              style={{
                margin: 0,
                fontFamily: "var(--font-serif), Georgia, serif",
                fontStyle: "normal",
                fontWeight: 400,
                fontSize: "clamp(13px, 1.05vw, 15px)",
                lineHeight: 1.52,
                color: "var(--ch-ink, #141413)",
              }}
            >
              <EditableText
                value={noteText}
                editable={editable}
                onCommit={(val) => onUpdateSpread?.(spread.id, { note: val })}
              />
            </p>

            <div
              className="font-mono"
              style={{
                borderTop: "1px solid var(--ch-rule, #d8d0c1)",
                paddingTop: "9px",
                display: "flex",
                alignItems: "baseline",
                justifyContent: "space-between",
                gap: "12px",
                fontSize: "12px",
                lineHeight: 1.25,
                color: "var(--ch-muted, #575248)",
              }}
            >
              <span>{footerLabel}</span>
              <span>{rightFolio}</span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
