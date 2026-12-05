"use client";

import React from "react";
import { EditableText } from "@/components/EditableText";
import type { PhotoAsset } from "@/lib/schema";
import {
  cleanCaptionText,
  dedupeDateRange,
  type SpreadTemplateProps,
} from "./types";

function formatFolio(pageNumber: number): string {
  return `p. ${String(pageNumber).padStart(2, "0")}`;
}

function splitWordAcrossSpine(word: string): [string, string] {
  const clean = word.trim().toUpperCase();
  if (!clean) return ["AUG", "UST"];
  if (clean.length === 1) return [clean, ""];
  const mid = Math.floor(clean.length / 2);
  return [clean.slice(0, mid), clean.slice(mid)];
}

function stripTrailingDate(headline: string, dateRangeLabel?: string): string {
  let out = headline.trim();
  const candidates = [dateRangeLabel, dedupeDateRange(dateRangeLabel)].filter(
    (c): c is string => Boolean(c && c.trim()),
  );
  for (const candidate of candidates) {
    const escaped = candidate.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`\\s*[·•–—-]\\s*${escaped}$`), "").trim();
  }
  out = out
    .replace(
      /\s*[·•–—-]\s*\d{2}\/\d{2}\/\d{2}(?:\s*[·•–—-]\s*\d{2}\/\d{2}\/\d{2})?$/,
      "",
    )
    .trim();
  return out || headline.trim();
}

export function GiantMonthOpenerSpread({
  issue,
  spread,
  photosById,
  editable = false,
  onUpdateSpread,
}: SpreadTemplateProps) {
  const startPage = spread.pageNumberStart ?? 3;
  const openerWord = (spread.chapterLabel || spread.headline || "August").trim();
  const displayWord = openerWord.toUpperCase();
  const [leftWord, rightWord] = splitWordAcrossSpine(displayWord);

  const frames = spread.photoIds
    .slice(0, 4)
    .map((id) => photosById[id])
    .filter((p): p is PhotoAsset => Boolean(p));

  const leftFrames = frames.slice(0, 2);
  const rightFrames = frames.slice(2, 4);

  const uniqueCities = Array.from(
    new Set(
      frames
        .map((f) => f.locationLabel?.trim())
        .filter((loc): loc is string => Boolean(loc)),
    ),
  );
  const leftTopKicker =
    uniqueCities.length > 0 ? uniqueCities.join(" · ") : "Chapter opener";
  const leftTopDate =
    dedupeDateRange(spread.dateRangeLabel) || String(issue.year);

  const rightHeadline = spread.headline
    ? stripTrailingDate(spread.headline, spread.dateRangeLabel)
    : `${openerWord} chapter`;

  const openerNote =
    spread.note ||
    spread.subheadline ||
    "High-summer frames sequenced across coastal light and evening tables.";

  return (
    <>
      {/* Left Page */}
      <div
        className="yz-page yz-page-left"
        style={{
          background: "var(--ch-bg, #f2c938)",
          color: "var(--ch-ink, #141413)",
          padding: "22px 0 20px 24px",
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr)",
          gridTemplateRows: "auto auto minmax(0, 1fr) auto",
          alignContent: "stretch",
        }}
      >
        <div
          className="font-mono"
          style={{
            marginRight: "22px",
            paddingBottom: "7px",
            borderBottom: "1px solid var(--ch-rule, rgba(20, 20, 19, 0.35))",
            display: "flex",
            justifyContent: "space-between",
            fontSize: "12px",
            fontWeight: 500,
          }}
        >
          <span>{leftTopKicker}</span>
          <span>{leftTopDate}</span>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            paddingRight: "1px",
            marginTop: "20px",
          }}
        >
          <h2
            className="font-display"
            style={{
              margin: 0,
              fontStyle: "normal",
              fontWeight: 800,
              fontSize: "clamp(5.2rem, 10.4vw, 9rem)",
              lineHeight: 0.84,
              letterSpacing: "-0.03em",
              color: "var(--ch-ink, #141413)",
              userSelect: "none",
            }}
          >
            {leftWord}
          </h2>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns:
              leftFrames.length <= 1
                ? "minmax(0, 1fr)"
                : "minmax(0, 1.06fr) minmax(0, 0.94fr)",
            gap: "14px",
            alignItems: "center",
            alignSelf: "center",
            paddingRight: "22px",
            minWidth: 0,
          }}
        >
          {leftFrames.map((photo, idx) => {
            const tag = `(${String(idx + 1).padStart(2, "0")})`;
            return (
              <div
                key={photo.id}
                style={{
                  position: "relative",
                  border: "4px solid #faf8f3",
                  background: "#faf8f3",
                  overflow: "hidden",
                  aspectRatio: idx === 0 ? "4 / 3" : "5 / 4",
                  transform: idx === 1 ? "translateY(12px)" : undefined,
                }}
              >
                <img
                  src={photo.url}
                  alt={
                    cleanCaptionText(spread.captions[photo.id], photo) ||
                    `Plate ${String(idx + 1).padStart(2, "0")}`
                  }
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    display: "block",
                  }}
                />
                <span
                  className="font-mono"
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    background: "#faf8f3",
                    color: "#141413",
                    fontSize: "12px",
                    fontWeight: 500,
                    lineHeight: 1,
                    padding: "4px 6px",
                  }}
                >
                  {tag}
                </span>
              </div>
            );
          })}
        </div>

        <div
          style={{
            marginRight: "22px",
            borderTop: "1.5px solid var(--ch-ink, #141413)",
            paddingTop: "10px",
            minHeight: "108px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: "16px",
            minWidth: 0,
          }}
        >
          <EditableText
            as="p"
            value={openerNote}
            editable={editable}
            onCommit={(next) => onUpdateSpread?.(spread.id, { note: next })}
            style={{
              margin: 0,
              fontSize: "13px",
              fontWeight: 500,
              lineHeight: 1.4,
              maxWidth: "340px",
              color: "var(--ch-ink, #141413)",
            }}
          />
          <span
            className="font-mono"
            style={{
              fontSize: "12px",
              fontWeight: 500,
              whiteSpace: "nowrap",
              color: "var(--ch-ink, #141413)",
            }}
          >
            {formatFolio(startPage)}
          </span>
        </div>
      </div>

      {/* Right Page */}
      <div
        className="yz-page yz-page-right"
        style={{
          background: "var(--ch-bg, #f2c938)",
          color: "var(--ch-ink, #141413)",
          padding: "22px 24px 20px 0",
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr)",
          gridTemplateRows: "auto auto minmax(0, 1fr) auto",
          alignContent: "stretch",
        }}
      >
        <div
          className="font-mono"
          style={{
            marginLeft: "22px",
            paddingBottom: "7px",
            borderBottom: "1px solid var(--ch-rule, rgba(20, 20, 19, 0.35))",
            display: "flex",
            justifyContent: "space-between",
            fontSize: "12px",
            fontWeight: 500,
          }}
        >
          <span>{rightHeadline}</span>
          <span>
            {frames.length} {frames.length === 1 ? "plate" : "plates"}
          </span>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "flex-start",
            paddingLeft: "1px",
            marginTop: "20px",
          }}
        >
          <span
            aria-hidden="true"
            className="font-display"
            style={{
              margin: 0,
              fontStyle: "normal",
              fontWeight: 800,
              fontSize: "clamp(5.2rem, 10.4vw, 9rem)",
              lineHeight: 0.84,
              letterSpacing: "-0.03em",
              color: "var(--ch-ink, #141413)",
              userSelect: "none",
            }}
          >
            {rightWord}
          </span>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns:
              rightFrames.length <= 1
                ? "minmax(0, 1fr)"
                : "minmax(0, 0.94fr) minmax(0, 1.06fr)",
            gap: "14px",
            alignItems: "center",
            alignSelf: "center",
            paddingLeft: "22px",
            minWidth: 0,
          }}
        >
          {rightFrames.map((photo, idx) => {
            const globalIdx = idx + 2;
            const tag = `(${String(globalIdx + 1).padStart(2, "0")})`;
            return (
              <div
                key={photo.id}
                style={{
                  position: "relative",
                  border: "4px solid #faf8f3",
                  background: "#faf8f3",
                  overflow: "hidden",
                  aspectRatio: idx === 0 ? "4 / 3" : "16 / 11",
                  transform:
                    idx === 0 ? "translateY(-10px)" : "translateY(8px)",
                }}
              >
                <img
                  src={photo.url}
                  alt={
                    cleanCaptionText(spread.captions[photo.id], photo) ||
                    `Plate ${String(globalIdx + 1).padStart(2, "0")}`
                  }
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    display: "block",
                  }}
                />
                <span
                  className="font-mono"
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    background: "#faf8f3",
                    color: "#141413",
                    fontSize: "12px",
                    fontWeight: 500,
                    lineHeight: 1,
                    padding: "4px 6px",
                  }}
                >
                  {tag}
                </span>
              </div>
            );
          })}
        </div>

        <div
          style={{
            marginLeft: "22px",
            borderTop: "1.5px solid var(--ch-ink, #141413)",
            paddingTop: "8px",
            minHeight: "108px",
            display: "flex",
            flexDirection: "column",
            gap: "5px",
            minWidth: 0,
          }}
        >
          <div
            className="font-mono"
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: "12px",
              fontWeight: 500,
            }}
          >
            <span>Plate legend</span>
            <span>{formatFolio(startPage + 1)}</span>
          </div>

          <ul
            style={{
              margin: 0,
              padding: 0,
              listStyle: "none",
              display: "flex",
              flexDirection: "column",
              gap: "3px",
              minWidth: 0,
            }}
          >
            {frames.map((photo, idx) => {
              const num = String(idx + 1).padStart(2, "0");
              const tag = `(${num})`;
              const metaStamp = [photo.dateStamp, photo.locationLabel]
                .filter(Boolean)
                .join(" · ");
              const cleaned = cleanCaptionText(spread.captions[photo.id], photo);
              const captionText = cleaned || `Plate ${num}`;
              return (
                <li
                  key={photo.id}
                  className="font-mono"
                  style={{
                    display: "flex",
                    gap: "6px",
                    alignItems: "baseline",
                    fontSize: "12px",
                    lineHeight: 1.3,
                    color: "var(--ch-ink, #141413)",
                    minWidth: 0,
                  }}
                >
                  <span style={{ flexShrink: 0 }}>{tag}</span>
                  <span
                    style={{
                      flex: 1,
                      minWidth: 0,
                      overflowWrap: "break-word",
                      whiteSpace: "normal",
                    }}
                  >
                    {metaStamp ? `${metaStamp} — ` : ""}
                    <EditableText
                      as="span"
                      value={captionText}
                      editable={editable}
                      onCommit={(next) =>
                        onUpdateSpread?.(spread.id, {
                          captionUpdate: { photoId: photo.id, caption: next },
                        })
                      }
                    />
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </>
  );
}
