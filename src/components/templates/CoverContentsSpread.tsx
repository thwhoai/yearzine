"use client";

import React from "react";
import { EditableText } from "@/components/EditableText";
import { dedupeDateRange, type SpreadTemplateProps } from "./types";

function formatFolio(pageNumber: number): string {
  return `p. ${String(pageNumber).padStart(2, "0")}`;
}

function stripTrailingDateFromTitle(
  title: string,
  dateRangeLabel?: string,
): string {
  let out = title.trim();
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
  return out || title.trim();
}

export function CoverContentsSpread({
  issue,
  spread,
  photosById,
  editable = false,
  onUpdateSpread,
}: SpreadTemplateProps) {
  const coverPhoto =
    (spread.photoIds[0] ? photosById[spread.photoIds[0]] : undefined) ??
    Object.values(photosById)[0];

  const startPage = spread.pageNumberStart ?? 1;
  const coverTitle = spread.headline || issue.title || "Yearzine";
  const coverSubtitle =
    spread.subheadline ||
    issue.subtitle ||
    "Archive edition · Camera roll annual";

  const chapterRows = issue.spreads.slice(1);

  const colophonRows: { label: string; value: string }[] = [
    { label: "Thesis", value: issue.direction.thesis },
    { label: "Own world", value: issue.direction.ownWorld },
    { label: "Story", value: issue.direction.story },
    { label: "Skeleton", value: issue.direction.skeleton },
    { label: "Form", value: issue.direction.form },
  ];

  return (
    <>
      {/* Left Page: Full-bleed cover */}
      <div
        className="yz-page yz-page-left"
        style={{
          background: "#141413",
          color: "#faf8f3",
        }}
      >
        {coverPhoto ? (
          <img
            src={coverPhoto.url}
            alt={spread.captions[coverPhoto.id] || coverTitle}
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: "center 44%",
              display: "block",
            }}
          />
        ) : null}

        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: "0 0 auto 0",
            height: "36%",
            background:
              "linear-gradient(180deg, rgba(12,11,10,0.78) 0%, rgba(12,11,10,0.42) 56%, rgba(12,11,10,0) 100%)",
            pointerEvents: "none",
          }}
        />
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: "auto 0 0 0",
            height: "30%",
            background:
              "linear-gradient(0deg, rgba(12,11,10,0.88) 0%, rgba(12,11,10,0.5) 58%, rgba(12,11,10,0) 100%)",
            pointerEvents: "none",
          }}
        />

        <div
          style={{
            position: "relative",
            zIndex: 2,
            height: "100%",
            padding: "24px 26px 22px 24px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          <div>
            <EditableText
              as="h1"
              value={coverTitle}
              editable={editable}
              onCommit={(next) =>
                onUpdateSpread?.(spread.id, { headline: next })
              }
              className="font-display"
              style={{
                margin: 0,
                fontStyle: "normal",
                fontWeight: 800,
                fontSize: "clamp(4.8rem, 8.2vw, 7.2rem)",
                lineHeight: 0.84,
                letterSpacing: "-0.02em",
                textTransform: "uppercase",
                color: "#f2c938",
              }}
            />
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "space-between",
              gap: "16px",
              borderTop: "1px solid rgba(250, 248, 243, 0.48)",
              paddingTop: "10px",
            }}
          >
            <span
              className="font-display"
              style={{
                fontStyle: "normal",
                fontWeight: 800,
                fontSize: "44px",
                lineHeight: 0.86,
                letterSpacing: "-0.02em",
                color: "#f2c938",
              }}
            >
              {issue.year}
            </span>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-end",
                gap: "3px",
                textAlign: "right",
                minWidth: 0,
              }}
            >
              <EditableText
                as="p"
                value={coverSubtitle}
                editable={editable}
                onCommit={(next) =>
                  onUpdateSpread?.(spread.id, { subheadline: next })
                }
                className="font-sans"
                style={{
                  margin: 0,
                  fontSize: "13px",
                  fontWeight: 500,
                  lineHeight: 1.3,
                  color: "#faf8f3",
                }}
              />
              <span
                className="font-mono"
                style={{
                  fontSize: "12px",
                  color: "#f2c938",
                }}
              >
                {formatFolio(startPage)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Right Page: Literary & photo-strip contents */}
      <div
        className="yz-page yz-page-right"
        style={{
          background: "#faf8f3",
          color: "#141413",
          padding: "22px 24px 18px 28px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          gap: "10px",
        }}
      >
        <div style={{ minHeight: 0 }}>
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              justifyContent: "space-between",
              borderBottom: "2px solid #141413",
              paddingBottom: "7px",
            }}
          >
            <h2
              className="font-display"
              style={{
                margin: 0,
                fontStyle: "normal",
                fontWeight: 800,
                fontSize: "42px",
                lineHeight: 0.88,
                letterSpacing: "-0.02em",
                textTransform: "uppercase",
                color: "#141413",
              }}
            >
              CONTENTS
            </h2>
            <span
              className="font-mono"
              style={{
                fontSize: "12px",
                fontWeight: 500,
                color: "#575248",
              }}
            >
              {formatFolio(startPage + 1)} · {issue.spreads.length} spreads
            </span>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              marginTop: "4px",
            }}
          >
            {chapterRows.map((item, idx) => {
              const rowPage = item.pageNumberStart ?? idx * 2 + 3;
              const rowPhoto = item.photoIds
                .map((id) => photosById[id])
                .find(Boolean);
              const dedupedDate = dedupeDateRange(item.dateRangeLabel);
              const rawTitle =
                item.headline || item.chapterLabel || `Chapter ${idx + 1}`;
              const rowTitle = stripTrailingDateFromTitle(
                rawTitle,
                item.dateRangeLabel,
              );
              const rowMeta = dedupeDateRange(
                [item.chapterLabel, dedupedDate].filter(Boolean).join(" · "),
              );

              return (
                <div
                  key={item.id}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "50px minmax(0, 1fr) 136px",
                    alignItems: "center",
                    gap: "10px",
                    padding: "7px 0",
                    borderBottom: "1px solid #d8d0c1",
                  }}
                >
                  <span
                    className="font-mono"
                    style={{
                      fontSize: "12px",
                      fontWeight: 500,
                      color: "#141413",
                    }}
                  >
                    {formatFolio(rowPage)}
                  </span>

                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "1px",
                      minWidth: 0,
                    }}
                  >
                    <span
                      style={{
                        fontSize: "13px",
                        fontWeight: 700,
                        lineHeight: 1.2,
                        color: "#141413",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {rowTitle}
                    </span>
                    {rowMeta ? (
                      <span
                        className="font-mono"
                        style={{
                          fontSize: "12px",
                          lineHeight: 1.25,
                          color: "#575248",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {rowMeta}
                      </span>
                    ) : null}
                  </div>

                  <div
                    style={{
                      width: "136px",
                      height: "28px",
                      overflow: "hidden",
                      border: "1px solid #d8d0c1",
                      background: "#eae4d7",
                    }}
                  >
                    {rowPhoto ? (
                      <img
                        src={rowPhoto.thumbUrl || rowPhoto.url}
                        alt={rowTitle}
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: "cover",
                          display: "block",
                        }}
                      />
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 5-row Editorial direction colophon */}
        <div style={{ borderTop: "1.5px solid #141413", paddingTop: "6px" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              paddingBottom: "5px",
              borderBottom: "1px solid #141413",
              fontSize: "12px",
              fontWeight: 600,
              color: "#141413",
            }}
          >
            <span>Editorial direction</span>
            <span className="font-mono" style={{ color: "#575248", fontWeight: 500 }}>
              {issue.density} · {issue.trim === "us_magazine" ? "US Mag" : "A4"}
            </span>
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            {colophonRows.map((row) => (
              <div
                key={row.label}
                style={{
                  display: "grid",
                  gridTemplateColumns: "92px minmax(0, 1fr)",
                  gap: "10px",
                  padding: "4px 0",
                  borderBottom: "1px solid #e4ddd0",
                  fontSize: "12px",
                  lineHeight: 1.3,
                }}
              >
                <span
                  className="font-mono"
                  style={{
                    color: "#575248",
                    fontWeight: 500,
                  }}
                >
                  {row.label}
                </span>
                <span
                  style={{
                    color: "#141413",
                    textAlign: "right",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                  title={row.value}
                >
                  {row.value}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
