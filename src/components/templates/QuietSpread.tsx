"use client";

import React from "react";
import { EditableText } from "@/components/EditableText";
import type { PhotoAsset } from "@/lib/schema";
import type { SpreadTemplateProps } from "./types";

function formatPageNumber(num: number): string {
  return `p. ${String(num).padStart(2, "0")}`;
}

function buildLeadStamp(photo: PhotoAsset | undefined): string {
  if (!photo) return "Quiet interval";
  const parts = [photo.dateStamp, photo.timeStamp, photo.locationLabel].filter(
    (part): part is string => Boolean(part && part.trim())
  );
  return parts.length > 0 ? parts.join(" · ") : photo.fileName;
}

function stripExifPrefix(raw: string): string {
  // Baseline planner builds captions as "DD/MM/YY · HH:mm · City — Description"
  const match = raw.match(/^\d{2}\/\d{2}\/\d{2}\s+·\s+[^—]+—\s+(.+)$/);
  return match ? match[1].trim() : raw.trim();
}

function truncateAtWord(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const sliced = text.slice(0, maxChars);
  const lastSpace = sliced.lastIndexOf(" ");
  return (lastSpace > 16 ? sliced.slice(0, lastSpace) : sliced).trimEnd() + "…";
}

function buildLeadCaption(existing: string | undefined): string {
  if (!existing || !existing.trim()) {
    return "Still river water holding late-afternoon sky";
  }
  return stripExifPrefix(existing);
}

function buildStampMeta(photo: PhotoAsset | undefined, index: number): string {
  const tag = `(0${index})`;
  if (!photo) return tag;
  const dateCity = [photo.dateStamp, photo.locationLabel]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(" ");
  return dateCity ? `${tag} ${dateCity}` : tag;
}

function buildStampCaption(
  photo: PhotoAsset | undefined,
  existing: string | undefined,
  index: number
): string {
  if (existing && existing.trim()) {
    const hasAutoPrefix = /^\d{2}\/\d{2}\/\d{2}\s+·\s+[^—]+—\s+/.test(existing);
    const cleaned = stripExifPrefix(existing);
    return hasAutoPrefix ? truncateAtWord(cleaned, 40) : cleaned;
  }
  if (!photo) return `Plate 0${index}`;
  const parts = [photo.locationLabel, photo.dateStamp].filter(
    (part): part is string => Boolean(part && part.trim())
  );
  return parts.length > 0 ? parts.join(" · ") : photo.fileName;
}

export function QuietSpread({
  spread,
  photosById,
  editable = false,
  onUpdateSpread,
}: SpreadTemplateProps) {
  const startPage = spread.pageNumberStart ?? 11;
  const leadId = spread.photoIds[0];
  const leadPhoto = leadId ? photosById[leadId] : undefined;
  const supportIds = spread.photoIds.slice(1, 4);

  const chapterLabel = spread.chapterLabel || "Quiet interval";
  const leadStamp = buildLeadStamp(leadPhoto);
  const leadCaption = buildLeadCaption(leadId ? spread.captions[leadId] : undefined);
  const headlineText = spread.headline || "Valley Water Before Dusk · 08/11/26";
  const noteText =
    spread.note ||
    "A pause between cities — open paper left deliberately bare so the light holds its own tempo.";

  return (
    <>
      {/* Left Page: 70%+ warm paper negative space centering single calm lead plate */}
      <div
        className="yz-page yz-page-left"
        style={{
          background: "var(--ch-bg, #faf8f3)",
          color: "var(--ch-ink, #141413)",
          padding: "32px 38px 22px 42px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        <div
          className="font-mono"
          style={{
            display: "flex",
            alignItems: "baseline",
            justifyContent: "space-between",
            gap: "12px",
            fontSize: "12px",
            lineHeight: 1.3,
            color: "var(--ch-muted, #575248)",
          }}
        >
          <EditableText
            value={chapterLabel}
            editable={editable}
            onCommit={(val) =>
              onUpdateSpread?.(spread.id, { chapterLabel: val })
            }
          />
          <span>{spread.dateRangeLabel || leadPhoto?.dateStamp || "Rest"}</span>
        </div>

        <figure
          style={{
            margin: "auto",
            width: "72%",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
          }}
        >
          <div
            style={{
              width: "100%",
              aspectRatio: "3 / 2",
              overflow: "hidden",
              background: "#eae4d6",
            }}
          >
            {leadPhoto ? (
              <img
                src={leadPhoto.url}
                alt={leadCaption}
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
            style={{
              borderTop: "1px solid var(--ch-rule, #d8d0c1)",
              paddingTop: "9px",
              display: "flex",
              flexDirection: "column",
              gap: "4px",
            }}
          >
            <span
              className="font-mono"
              style={{
                fontSize: "12px",
                lineHeight: 1.3,
                color: "var(--ch-muted, #575248)",
                fontStyle: "normal",
              }}
            >
              {leadStamp}
            </span>
            {leadId ? (
              <span
                style={{
                  fontFamily: "var(--font-serif), Georgia, serif",
                  fontStyle: "normal",
                  fontSize: "13px",
                  lineHeight: 1.4,
                  color: "var(--ch-ink, #141413)",
                }}
              >
                <EditableText
                  value={leadCaption}
                  editable={editable}
                  onCommit={(val) =>
                    onUpdateSpread?.(spread.id, {
                      captionUpdate: { photoId: leadId, caption: val },
                    })
                  }
                />
              </span>
            ) : null}
          </figcaption>
        </figure>

        <div
          className="font-mono"
          style={{
            display: "flex",
            alignItems: "baseline",
            justifyContent: "space-between",
            fontSize: "12px",
            lineHeight: 1.3,
            color: "var(--ch-muted, #575248)",
          }}
        >
          <span>{formatPageNumber(startPage)}</span>
          <span>{leadPhoto?.locationLabel || "Quiet plate"}</span>
        </div>
      </div>

      {/* Right Page: Vast open uncoated paper above up to 3 small baseline frames */}
      <div
        className="yz-page yz-page-right"
        style={{
          background: "var(--ch-bg, #faf8f3)",
          color: "var(--ch-ink, #141413)",
          padding: "32px 42px 22px 38px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        <div
          className="font-mono"
          style={{
            display: "flex",
            justifyContent: "flex-end",
            fontSize: "12px",
            lineHeight: 1.3,
            color: "var(--ch-muted, #575248)",
          }}
        >
          <span>Still hours</span>
        </div>

        <div
          style={{
            marginTop: "auto",
            display: "flex",
            flexDirection: "column",
            gap: "14px",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <h2
              style={{
                margin: 0,
                fontFamily: "var(--font-serif), Georgia, serif",
                fontStyle: "normal",
                fontWeight: 400,
                fontSize: "clamp(19px, 1.75vw, 24px)",
                lineHeight: 1.18,
                letterSpacing: "-0.01em",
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

            <p
              style={{
                margin: 0,
                maxWidth: "46ch",
                fontFamily: "var(--font-serif), Georgia, serif",
                fontStyle: "normal",
                fontWeight: 400,
                fontSize: "14px",
                lineHeight: 1.5,
                color: "var(--ch-muted, #575248)",
              }}
            >
              <EditableText
                value={noteText}
                editable={editable}
                onCommit={(val) => onUpdateSpread?.(spread.id, { note: val })}
              />
            </p>
          </div>

          {supportIds.length > 0 ? (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: `repeat(${Math.min(
                  3,
                  supportIds.length
                )}, minmax(0, 1fr))`,
                gap: "14px",
                alignItems: "start",
              }}
            >
              {supportIds.map((pid, idx) => {
                const photo = photosById[pid];
                const meta = buildStampMeta(photo, idx + 1);
                const caption = buildStampCaption(
                  photo,
                  spread.captions[pid],
                  idx + 1
                );
                return (
                  <figure
                    key={pid}
                    style={{
                      margin: 0,
                      display: "flex",
                      flexDirection: "column",
                      gap: "6px",
                      minWidth: 0,
                    }}
                  >
                    <div
                      style={{
                        width: "100%",
                        aspectRatio: "3 / 2",
                        overflow: "hidden",
                        background: "#eae4d6",
                      }}
                    >
                      {photo ? (
                        <img
                          src={photo.url}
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
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "2px",
                        minWidth: 0,
                        fontStyle: "normal",
                      }}
                    >
                      <span
                        style={{
                          fontFamily:
                            "var(--font-sans), system-ui, sans-serif",
                          fontVariantNumeric: "tabular-nums",
                          fontSize: "12px",
                          lineHeight: 1.25,
                          color: "var(--ch-muted, #575248)",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {meta}
                      </span>
                      <span
                        style={{
                          fontFamily: "var(--font-serif), Georgia, serif",
                          fontStyle: "normal",
                          fontSize: "12px",
                          lineHeight: 1.35,
                          color: "var(--ch-ink, #141413)",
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
                      </span>
                    </figcaption>
                  </figure>
                );
              })}
            </div>
          ) : null}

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
            <span>{spread.subheadline || "Breathing interval"}</span>
            <span>{formatPageNumber(startPage + 1)}</span>
          </div>
        </div>
      </div>
    </>
  );
}
