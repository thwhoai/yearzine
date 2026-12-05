"use client";

import React, { useState } from "react";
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

function buildLeadStamp(photo: PhotoAsset | undefined): string {
  if (!photo) return "";
  const parts = [photo.dateStamp, photo.timeStamp, photo.locationLabel].filter(
    (part): part is string => Boolean(part && part.trim())
  );
  return parts.length > 0 ? parts.join(" · ") : photo.fileName;
}

function truncateAtWord(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const sliced = text.slice(0, maxChars);
  const lastSpace = sliced.lastIndexOf(" ");
  return (lastSpace > 16 ? sliced.slice(0, lastSpace) : sliced).trimEnd() + "…";
}

function buildStampMeta(photo: PhotoAsset | undefined, index: number): string {
  const tag = `(0${index})`;
  const stamp = photo?.timeStamp || photo?.dateStamp;
  return [tag, stamp]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(" · ");
}

function PlateUnavailable() {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#eae4d6",
        color: "#575248",
        fontFamily: "var(--font-mono), ui-monospace, monospace",
        fontSize: "12px",
        letterSpacing: "0.04em",
        padding: "8px",
        textAlign: "center",
      }}
    >
      Plate unavailable
    </div>
  );
}

export function QuietSpread({
  spread,
  photosById,
  editable = false,
  onUpdateSpread,
}: SpreadTemplateProps) {
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
  const markFailed = (url: string) =>
    setFailedUrls((prev) => (prev[url] ? prev : { ...prev, [url]: true }));

  const startPage = spread.pageNumberStart ?? 11;
  const leadId = spread.photoIds[0];
  const leadPhoto = leadId ? photosById[leadId] : undefined;
  const leadFailed = Boolean(leadPhoto && failedUrls[leadPhoto.url]);
  const supportIds = spread.photoIds.slice(1, 4);

  const chapterLabel =
    spread.chapterLabel?.trim() ||
    leadPhoto?.locationLabel?.trim() ||
    leadPhoto?.dateStamp ||
    "Field notes";
  const leadStamp = buildLeadStamp(leadPhoto);
  const cleanDateRange = dedupeDateRange(spread.dateRangeLabel);
  const topDateLabel =
    cleanDateRange &&
    cleanDateRange !== leadStamp &&
    cleanDateRange !== chapterLabel &&
    !leadStamp.includes(cleanDateRange)
      ? cleanDateRange
      : "";
  const leadCaption = leadId
    ? cleanCaptionText(spread.captions[leadId], leadPhoto)
    : "";
  const headlineText = spread.headline?.trim() ?? "";
  const noteText = spread.note?.trim() ?? "";
  const footerLabel = spread.subheadline?.trim() ?? "";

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
            placeholder="Chapter"
            onCommit={(val) =>
              onUpdateSpread?.(spread.id, { chapterLabel: val })
            }
          />
          {topDateLabel ? <span>{topDateLabel}</span> : null}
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
            {leadPhoto && !leadFailed ? (
              <img
                src={leadPhoto.url}
                alt={leadCaption || leadStamp || leadPhoto.fileName}
                data-iphone={leadPhoto.isIphone ? "true" : "false"}
                onError={() => markFailed(leadPhoto.url)}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  objectPosition:
                    spread.focalPoints?.[leadPhoto.id] ??
                    (leadPhoto.aspectRatio && leadPhoto.aspectRatio < 0.9
                      ? "50% 28%"
                      : "50% 50%"),
                  display: "block",
                }}
              />
            ) : (
              <PlateUnavailable />
            )}
          </div>

          {leadStamp || (leadId && (leadCaption || editable)) ? (
            <figcaption
              style={{
                borderTop: "1px solid var(--ch-rule, #d8d0c1)",
                paddingTop: "9px",
                display: "flex",
                flexDirection: "column",
                gap: "4px",
              }}
            >
              {leadStamp ? (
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
              ) : null}
              {leadId && (leadCaption || editable) ? (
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
                    placeholder="Add caption…"
                    onCommit={(val) =>
                      onUpdateSpread?.(spread.id, {
                        captionUpdate: { photoId: leadId, caption: val },
                      })
                    }
                  />
                </span>
              ) : null}
            </figcaption>
          ) : null}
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
          {headlineText || noteText || editable ? (
            <div
              style={{ display: "flex", flexDirection: "column", gap: "6px" }}
            >
              {headlineText || editable ? (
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
                    placeholder="Add spread title…"
                    onCommit={(val) =>
                      onUpdateSpread?.(spread.id, { headline: val })
                    }
                  />
                </h2>
              ) : null}

              {noteText || editable ? (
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
                    placeholder="Add note…"
                    onCommit={(val) =>
                      onUpdateSpread?.(spread.id, { note: val })
                    }
                  />
                </p>
              ) : null}
            </div>
          ) : null}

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
                const photoFailed = Boolean(photo && failedUrls[photo.url]);
                const meta = buildStampMeta(photo, idx + 1);
                const cleanDesc = cleanCaptionText(spread.captions[pid], photo);
                const displayDesc = cleanDesc
                  ? truncateAtWord(cleanDesc, 44)
                  : "";
                const locationFallback = photo?.locationLabel?.trim() || "";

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
                      {photo && !photoFailed ? (
                        <img
                          src={photo.url}
                          alt={
                            displayDesc ||
                            locationFallback ||
                            photo.fileName ||
                            meta
                          }
                          data-iphone={photo.isIphone ? "true" : "false"}
                          onError={() => markFailed(photo.url)}
                          style={{
                            width: "100%",
                            height: "100%",
                            objectFit: "cover",
                            objectPosition:
                              spread.focalPoints?.[photo.id] ??
                              (photo.aspectRatio && photo.aspectRatio < 0.9
                                ? "50% 28%"
                                : "50% 50%"),
                            display: "block",
                          }}
                        />
                      ) : (
                        <PlateUnavailable />
                      )}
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
                      {displayDesc || editable ? (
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
                            value={displayDesc}
                            editable={editable}
                            placeholder="Add caption…"
                            onCommit={(val) =>
                              onUpdateSpread?.(spread.id, {
                                captionUpdate: { photoId: pid, caption: val },
                              })
                            }
                          />
                        </span>
                      ) : locationFallback ? (
                        <span
                          style={{
                            fontFamily: "var(--font-serif), Georgia, serif",
                            fontStyle: "normal",
                            fontSize: "12px",
                            lineHeight: 1.35,
                            color: "var(--ch-ink, #141413)",
                          }}
                        >
                          {locationFallback}
                        </span>
                      ) : null}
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
            <span>{footerLabel}</span>
            <span>{formatPageNumber(startPage + 1)}</span>
          </div>
        </div>
      </div>
    </>
  );
}
