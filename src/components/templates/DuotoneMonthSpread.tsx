"use client";

import React from "react";
import { EditableText } from "@/components/EditableText";
import type { ChapterColor, DuotonePreset, PhotoAsset, SpreadPlan } from "@/lib/schema";
import type { SpreadTemplateProps } from "./types";

interface DuotonePalette {
  bg: string;
  ink: string;
  muted: string;
  rule: string;
  softRule: string;
  washLabel: string;
}

function getPalette(chapterColor: ChapterColor, duotone: DuotonePreset): DuotonePalette {
  if (chapterColor !== "paper") {
    return {
      bg: "var(--ch-bg, #faf8f3)",
      ink: "var(--ch-ink, #141413)",
      muted: "var(--ch-muted, #575248)",
      rule: "var(--ch-ink, #141413)",
      softRule: "var(--ch-rule, #d8d0c1)",
      washLabel:
        duotone === "cobalt"
          ? "Prussian cobalt wash"
          : duotone === "olive"
            ? "Archival olive wash"
            : duotone === "terracotta"
              ? "Burnt terracotta wash"
              : "Two-ink study",
    };
  }

  switch (duotone) {
    case "olive":
      return {
        bg: "#faf8f3",
        ink: "#1f2d1a",
        muted: "#3d4f36",
        rule: "#1f2d1a",
        softRule: "rgba(31, 45, 26, 0.25)",
        washLabel: "Moss olive · #1F2D1A",
      };
    case "terracotta":
      return {
        bg: "#faf8f3",
        ink: "#4a1e12",
        muted: "#6b3828",
        rule: "#4a1e12",
        softRule: "rgba(74, 30, 18, 0.25)",
        washLabel: "Burnt terracotta · #4A1E12",
      };
    case "cobalt":
    default:
      return {
        bg: "#faf8f3",
        ink: "#0e2248",
        muted: "#2c436b",
        rule: "#0e2248",
        softRule: "rgba(14, 34, 72, 0.24)",
        washLabel: duotone === "none" ? "Archival monochrome" : "Prussian cobalt · #0E2248",
      };
  }
}

function formatCoords(photo: PhotoAsset | undefined): string {
  if (photo?.gps) {
    const latDir = photo.gps.latitude >= 0 ? "N" : "S";
    const lonDir = photo.gps.longitude >= 0 ? "E" : "W";
    return `${Math.abs(photo.gps.latitude).toFixed(2)}°${latDir} ${Math.abs(photo.gps.longitude).toFixed(2)}°${lonDir}`;
  }
  return photo?.locationLabel ?? "Archive";
}

function getCaption(spread: SpreadPlan, photo: PhotoAsset, fallbackIdx: number): string {
  const raw =
    spread.captions[photo.id] ||
    photo.locationLabel ||
    `Plate ${String(fallbackIdx + 1).padStart(2, "0")}`;
  // Strip redundant "DD/MM/YY · HH:mm · City — " prefix when timestamp/location are shown separately.
  return raw.replace(/^\d{2}\/\d{2}\/\d{2}\s*·\s*\d{2}:\d{2}\s*·\s*[^—]+—\s*/, "") || raw;
}

export function DuotoneMonthSpread({
  issue,
  spread,
  photosById,
  editable = false,
  onUpdateSpread,
}: SpreadTemplateProps) {
  const photos = spread.photoIds
    .map((id) => photosById[id])
    .filter((p): p is PhotoAsset => Boolean(p));

  const leadPhoto = photos[0];
  const contactPhotos = photos.slice(1, 5);
  const duotoneClass =
    spread.duotone && spread.duotone !== "none" ? `yz-duotone-${spread.duotone}` : "";
  const palette = getPalette(spread.chapterColor, spread.duotone);

  const pageStart = spread.pageNumberStart ?? 7;
  const leftFolio = `p. ${String(pageStart).padStart(2, "0")}`;
  const rightFolio = `p. ${String(pageStart + 1).padStart(2, "0")}`;

  const commitCaption = (photoId: string, caption: string) => {
    onUpdateSpread?.(spread.id, { captionUpdate: { photoId, caption } });
  };

  return (
    <>
      {/* Left Page */}
      <div
        className="yz-page yz-page-left"
        style={{
          display: "flex",
          flexDirection: "column",
          padding: "22px 26px 18px 30px",
          background: palette.bg,
          color: palette.ink,
          fontStyle: "normal",
        }}
      >
        <div
          className="font-mono"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "5px 0",
            borderTop: `1px solid ${palette.rule}`,
            borderBottom: `1px solid ${palette.rule}`,
            fontSize: "12px",
            fontWeight: 500,
          }}
        >
          <span>{spread.dateRangeLabel || "Plate IV · Monograph"}</span>
          <span style={{ color: palette.muted }}>Two-ink monograph</span>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "space-between",
            gap: "12px",
            padding: "10px 0 8px",
            borderBottom: `1px solid ${palette.rule}`,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <EditableText
              as="h1"
              className="font-display"
              value={spread.chapterLabel ?? "Kyoto"}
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
                color: palette.ink,
              }}
            />
            {spread.headline && (
              <EditableText
                as="p"
                value={spread.headline}
                editable={editable}
                onCommit={(headline) => onUpdateSpread?.(spread.id, { headline })}
                style={{
                  margin: "5px 0 0",
                  fontSize: "13px",
                  fontWeight: 500,
                  lineHeight: 1.25,
                  color: palette.ink,
                }}
              />
            )}
          </div>
          <div
            className="font-mono"
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-end",
              gap: "2px",
              fontSize: "12px",
              lineHeight: 1.25,
              flexShrink: 0,
            }}
          >
            <span>{formatCoords(leadPhoto)}</span>
            <span style={{ color: palette.muted }}>{palette.washLabel}</span>
          </div>
        </div>

        {leadPhoto && (
          <figure
            style={{
              margin: "14px 0 0",
              flex: 1,
              minHeight: 0,
              display: "flex",
              flexDirection: "column",
              gap: "6px",
            }}
          >
            <div
              style={{
                flex: 1,
                minHeight: 0,
                width: "100%",
                overflow: "hidden",
                border: `1px solid ${palette.softRule}`,
                background: "#e9e4d8",
              }}
            >
              <img
                src={leadPhoto.url}
                alt={getCaption(spread, leadPhoto, 0)}
                className={duotoneClass}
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
                lineHeight: 1.3,
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "8px",
                  color: palette.muted,
                }}
              >
                <span style={{ fontWeight: 500, color: palette.ink }}>(01)</span>
                <span style={{ whiteSpace: "nowrap" }}>
                  {[leadPhoto.dateStamp, leadPhoto.timeStamp].filter(Boolean).join(" · ") || "—"}
                </span>
              </div>
              <EditableText
                as="span"
                value={getCaption(spread, leadPhoto, 0)}
                editable={editable}
                onCommit={(val) => commitCaption(leadPhoto.id, val)}
                style={{ color: palette.ink }}
              />
            </figcaption>
          </figure>
        )}

        {/* Hairline EXIF Specification Table */}
        <div style={{ marginTop: "12px", flexShrink: 0 }}>
          <table
            className="font-mono"
            style={{
              width: "100%",
              borderCollapse: "collapse",
              fontSize: "12px",
              lineHeight: 1.25,
              color: palette.ink,
            }}
          >
            <thead>
              <tr>
                <th
                  style={{
                    textAlign: "left",
                    fontWeight: 500,
                    padding: "4px 6px 4px 0",
                    borderTop: `1px solid ${palette.rule}`,
                    borderBottom: `1px solid ${palette.rule}`,
                  }}
                >
                  Frame
                </th>
                <th
                  style={{
                    textAlign: "left",
                    fontWeight: 500,
                    padding: "4px 6px 4px 0",
                    borderTop: `1px solid ${palette.rule}`,
                    borderBottom: `1px solid ${palette.rule}`,
                  }}
                >
                  Subject
                </th>
                <th
                  style={{
                    textAlign: "left",
                    fontWeight: 500,
                    padding: "4px 12px 4px 0",
                    borderTop: `1px solid ${palette.rule}`,
                    borderBottom: `1px solid ${palette.rule}`,
                  }}
                >
                  Timestamp
                </th>
                <th
                  style={{
                    textAlign: "right",
                    fontWeight: 500,
                    padding: "4px 0",
                    borderTop: `1px solid ${palette.rule}`,
                    borderBottom: `1px solid ${palette.rule}`,
                  }}
                >
                  Location
                </th>
              </tr>
            </thead>
            <tbody>
              {photos.slice(0, 5).map((photo, index) => {
                const isLast = index === Math.min(photos.length, 5) - 1;
                const rowBorder = isLast
                  ? `1px solid ${palette.rule}`
                  : `1px solid ${palette.softRule}`;
                return (
                  <tr key={photo.id}>
                    <td style={{ padding: "4px 6px 4px 0", borderBottom: rowBorder }}>
                      {String(index + 1).padStart(2, "0")}
                    </td>
                    <td style={{ padding: "4px 6px 4px 0", borderBottom: rowBorder }}>
                      <EditableText
                        as="span"
                        value={getCaption(spread, photo, index)}
                        editable={editable}
                        onCommit={(val) => commitCaption(photo.id, val)}
                      />
                    </td>
                    <td
                      style={{
                        padding: "4px 12px 4px 0",
                        borderBottom: rowBorder,
                        color: palette.muted,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {[photo.dateStamp, photo.timeStamp].filter(Boolean).join(" · ") || "—"}
                    </td>
                    <td
                      style={{
                        padding: "4px 0",
                        borderBottom: rowBorder,
                        textAlign: "right",
                        color: palette.muted,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {formatCoords(photo)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div
            className="font-mono"
            style={{
              marginTop: "8px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: "12px",
              color: palette.muted,
            }}
          >
            <span>{leftFolio}</span>
            <span>{spread.subheadline ?? "Archival duotone study"}</span>
          </div>
        </div>
      </div>

      {/* Right Page */}
      <div
        className="yz-page yz-page-right"
        style={{
          display: "flex",
          flexDirection: "column",
          padding: "22px 30px 18px 26px",
          background: palette.bg,
          color: palette.ink,
          fontStyle: "normal",
        }}
      >
        <div
          className="font-mono"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "5px 0",
            borderTop: `1px solid ${palette.rule}`,
            borderBottom: `1px solid ${palette.rule}`,
            fontSize: "12px",
            fontWeight: 500,
          }}
        >
          <span>
            Contact plates (02)–({String(Math.max(2, Math.min(5, photos.length))).padStart(2, "0")})
          </span>
          <span style={{ color: palette.muted }}>{rightFolio}</span>
        </div>

        {/* Asymmetric Contact Plate Grid */}
        {contactPhotos.length >= 4 ? (
          <div
            style={{
              marginTop: "14px",
              flex: 1,
              minHeight: 0,
              display: "grid",
              gridTemplateColumns: "repeat(12, 1fr)",
              gridTemplateRows: "1.15fr 0.85fr",
              gap: "12px 12px",
            }}
          >
            {/* (02) Tall Left */}
            <figure
              style={{
                margin: 0,
                gridColumn: "1 / 8",
                display: "flex",
                flexDirection: "column",
                gap: "5px",
                minHeight: 0,
              }}
            >
              <div
                style={{
                  flex: 1,
                  minHeight: 0,
                  overflow: "hidden",
                  border: `1px solid ${palette.softRule}`,
                }}
              >
                <img
                  src={contactPhotos[0].url}
                  alt={getCaption(spread, contactPhotos[0], 1)}
                  className={duotoneClass}
                  style={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }}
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
                  <span style={{ fontWeight: 500 }}>(02)</span>
                  <span style={{ color: palette.muted, whiteSpace: "nowrap" }}>
                    {contactPhotos[0].timeStamp ?? "—"}
                  </span>
                </div>
                <EditableText
                  as="span"
                  value={getCaption(spread, contactPhotos[0], 1)}
                  editable={editable}
                  onCommit={(val) => commitCaption(contactPhotos[0].id, val)}
                />
              </figcaption>
            </figure>

            {/* Colophon Note + (03) */}
            <div
              style={{
                gridColumn: "8 / 13",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: "10px",
                minHeight: 0,
              }}
            >
              <div
                style={{
                  borderTop: `1px solid ${palette.rule}`,
                  borderBottom: `1px solid ${palette.softRule}`,
                  padding: "7px 0",
                  fontSize: "12px",
                  lineHeight: 1.4,
                  color: palette.ink,
                }}
              >
                <EditableText
                  as="p"
                  value={
                    spread.note ??
                    "Mixed-light camera frames unified under a single archival duotone wash."
                  }
                  editable={editable}
                  onCommit={(note) => onUpdateSpread?.(spread.id, { note })}
                  style={{ margin: 0 }}
                />
              </div>

              <figure
                style={{
                  margin: 0,
                  flex: 1,
                  minHeight: 0,
                  display: "flex",
                  flexDirection: "column",
                  gap: "5px",
                }}
              >
                <div
                  style={{
                    flex: 1,
                    minHeight: 0,
                    overflow: "hidden",
                    border: `1px solid ${palette.softRule}`,
                  }}
                >
                  <img
                    src={contactPhotos[1].url}
                    alt={getCaption(spread, contactPhotos[1], 2)}
                    className={duotoneClass}
                    style={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }}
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
                    <span style={{ fontWeight: 500 }}>(03)</span>
                    <span style={{ color: palette.muted, whiteSpace: "nowrap" }}>
                      {contactPhotos[1].timeStamp ?? "—"}
                    </span>
                  </div>
                  <EditableText
                    as="span"
                    value={getCaption(spread, contactPhotos[1], 2)}
                    editable={editable}
                    onCommit={(val) => commitCaption(contactPhotos[1].id, val)}
                  />
                </figcaption>
              </figure>
            </div>

            {/* (04) Bottom Left */}
            <figure
              style={{
                margin: 0,
                gridColumn: "1 / 6",
                display: "flex",
                flexDirection: "column",
                gap: "5px",
                minHeight: 0,
              }}
            >
              <div
                style={{
                  flex: 1,
                  minHeight: 0,
                  overflow: "hidden",
                  border: `1px solid ${palette.softRule}`,
                }}
              >
                <img
                  src={contactPhotos[2].url}
                  alt={getCaption(spread, contactPhotos[2], 3)}
                  className={duotoneClass}
                  style={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }}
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
                  <span style={{ fontWeight: 500 }}>(04)</span>
                  <span style={{ color: palette.muted, whiteSpace: "nowrap" }}>
                    {contactPhotos[2].timeStamp ?? "—"}
                  </span>
                </div>
                <EditableText
                  as="span"
                  value={getCaption(spread, contactPhotos[2], 3)}
                  editable={editable}
                  onCommit={(val) => commitCaption(contactPhotos[2].id, val)}
                />
              </figcaption>
            </figure>

            {/* (05) Bottom Right */}
            <figure
              style={{
                margin: 0,
                gridColumn: "6 / 13",
                display: "flex",
                flexDirection: "column",
                gap: "5px",
                minHeight: 0,
              }}
            >
              <div
                style={{
                  flex: 1,
                  minHeight: 0,
                  overflow: "hidden",
                  border: `1px solid ${palette.softRule}`,
                }}
              >
                <img
                  src={contactPhotos[3].url}
                  alt={getCaption(spread, contactPhotos[3], 4)}
                  className={duotoneClass}
                  style={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }}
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
                  <span style={{ fontWeight: 500 }}>(05)</span>
                  <span style={{ color: palette.muted, whiteSpace: "nowrap" }}>
                    {contactPhotos[3].timeStamp ?? "—"}
                  </span>
                </div>
                <EditableText
                  as="span"
                  value={getCaption(spread, contactPhotos[3], 4)}
                  editable={editable}
                  onCommit={(val) => commitCaption(contactPhotos[3].id, val)}
                />
              </figcaption>
            </figure>
          </div>
        ) : (
          <div
            style={{
              marginTop: "14px",
              flex: 1,
              minHeight: 0,
              display: "flex",
              flexDirection: "column",
              gap: "14px",
            }}
          >
            <div
              style={{
                borderTop: `1px solid ${palette.rule}`,
                borderBottom: `1px solid ${palette.softRule}`,
                padding: "8px 0",
                fontSize: "13px",
                lineHeight: 1.45,
              }}
            >
              <EditableText
                as="p"
                value={
                  spread.note ??
                  "Mixed-light camera frames unified under a single archival duotone wash."
                }
                editable={editable}
                onCommit={(note) => onUpdateSpread?.(spread.id, { note })}
                style={{ margin: 0 }}
              />
            </div>

            <div
              style={{
                flex: 1,
                minHeight: 0,
                display: "grid",
                gridTemplateColumns: contactPhotos.length > 1 ? "1fr 1fr" : "1fr",
                gap: "12px",
              }}
            >
              {contactPhotos.map((photo, idx) => (
                <figure
                  key={photo.id}
                  style={{
                    margin: 0,
                    display: "flex",
                    flexDirection: "column",
                    gap: "5px",
                    minHeight: 0,
                  }}
                >
                  <div
                    style={{
                      flex: 1,
                      minHeight: 0,
                      overflow: "hidden",
                      border: `1px solid ${palette.softRule}`,
                    }}
                  >
                    <img
                      src={photo.url}
                      alt={getCaption(spread, photo, idx + 1)}
                      className={duotoneClass}
                      style={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }}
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
                      <span style={{ fontWeight: 500 }}>({String(idx + 2).padStart(2, "0")})</span>
                      <span style={{ color: palette.muted, whiteSpace: "nowrap" }}>
                        {photo.timeStamp ?? "—"}
                      </span>
                    </div>
                    <EditableText
                      as="span"
                      value={getCaption(spread, photo, idx + 1)}
                      editable={editable}
                      onCommit={(val) => commitCaption(photo.id, val)}
                    />
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        )}

        <div
          className="font-mono"
          style={{
            marginTop: "10px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: "12px",
            color: palette.muted,
            flexShrink: 0,
          }}
        >
          <span>{issue.title}</span>
          <span>{rightFolio}</span>
        </div>
      </div>
    </>
  );
}
