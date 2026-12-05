"use client";

import { useEffect, useState } from "react";

import type { IssueBundle, PhotoAsset } from "@/lib/schema";

interface EditorialDecisionsDrawerProps {
  open: boolean;
  bundle: IssueBundle;
  photosById: Record<string, PhotoAsset>;
  onClose: () => void;
  onOpenGeminiModal?: () => void;
  onJumpToSpread?: (spreadId: string) => void;
}

type DrawerTab = "cuts" | "direction" | "critic";

function DrawerImage({
  src,
  alt,
  fallbackText,
}: {
  src: string | null | undefined;
  alt: string;
  fallbackText: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <span
        className="font-mono"
        style={{
          fontSize: "12px",
          color: "#575248",
          textAlign: "center",
          padding: "6px",
        }}
      >
        {fallbackText}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      onError={() => setFailed(true)}
      style={{
        width: "100%",
        height: "100%",
        objectFit: "cover",
        display: "block",
      }}
    />
  );
}

/**
 * Slide-over editorial inspection drawer exposing curation cuts, hero rationales,
 * the 5-part Art Direction Contract, and the Fresh-Context Critic Before/After proof.
 */
export function EditorialDecisionsDrawer({
  open,
  bundle,
  photosById,
  onClose,
  onOpenGeminiModal,
  onJumpToSpread,
}: EditorialDecisionsDrawerProps) {
  const [activeTab, setActiveTab] = useState<DrawerTab>("cuts");

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const { decisions, issuePlan } = bundle;
  const cutItems = decisions.triageItems.filter((item) => !item.keep);
  const { direction } = issuePlan;
  const { critic } = decisions;

  const directionRows: { label: string; value: string }[] = [
    { label: "Thesis", value: direction.thesis },
    { label: "Own world", value: direction.ownWorld },
    { label: "Story", value: direction.story },
    { label: "Skeleton", value: direction.skeleton },
    { label: "Form", value: direction.form },
  ];

  const spreadTitleById: Record<string, string> = {};
  for (let i = 0; i < issuePlan.spreads.length; i++) {
    const s = issuePlan.spreads[i];
    const start = String(s.pageNumberStart ?? i * 2 + 1).padStart(2, "0");
    const end = String((s.pageNumberStart ?? i * 2 + 1) + 1).padStart(2, "0");
    spreadTitleById[s.id] = `p. ${start}–${end} ${s.chapterLabel || s.headline || s.template}`;
  }

  const handleJump = (spreadId: string) => {
    onJumpToSpread?.(spreadId);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Editorial decisions"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 70,
        background: "rgba(22, 21, 19, 0.36)",
        display: "flex",
        justifyContent: "flex-end",
      }}
    >
      <aside
        style={{
          width: "min(680px, 100vw)",
          height: "100%",
          background: "#FAF8F3",
          color: "#161513",
          borderLeft: "1px solid #D8D0C1",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "16px 22px",
            background: "#EFEAE0",
            borderBottom: "1px solid #D8D0C1",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
          }}
        >
          <div>
            <h2
              style={{
                margin: 0,
                fontSize: "18px",
                fontWeight: 600,
                color: "#161513",
              }}
            >
              Editorial decisions
            </h2>
            <p
              className="font-mono"
              style={{
                margin: "3px 0 0",
                fontSize: "12px",
                color: "#575248",
              }}
            >
              {decisions.pipelineMode === "gemini"
                ? "Gemini 4 editorial desk"
                : "Deterministic curation desk"}{" "}
              · {decisions.totalIngested} ingested · {decisions.totalKept} kept ·{" "}
              {decisions.totalCut} cut
            </p>
          </div>

          <button
            type="button"
            className="yz-btn"
            onClick={onClose}
            style={{ fontSize: "12px", padding: "6px 12px" }}
          >
            Close
          </button>
        </div>

        {decisions.geminiWarning && (
          <div
            role="alert"
            style={{
              padding: "10px 22px",
              background: "#FDF2F0",
              borderBottom: "1px solid #D8D0C1",
              color: "#7A1910",
              fontSize: "12px",
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "10px",
            }}
          >
            <span>{decisions.geminiWarning}</span>
            {onOpenGeminiModal && (
              <button
                type="button"
                className="yz-btn"
                onClick={() => {
                  onClose();
                  onOpenGeminiModal();
                }}
                style={{ fontSize: "12px", padding: "4px 10px" }}
              >
                Update Gemini key
              </button>
            )}
          </div>
        )}

        {/* Tab strip */}
        <div
          role="tablist"
          aria-label="Editorial decision sections"
          style={{
            display: "flex",
            borderBottom: "1px solid #D8D0C1",
            background: "#F6F3EC",
            padding: "0 22px",
            gap: "20px",
          }}
        >
          {[
            {
              id: "cuts" as const,
              label: `Curation cuts (${decisions.totalKept} kept / ${decisions.totalCut} cut)`,
            },
            { id: "direction" as const, label: "Direction contract" },
            {
              id: "critic" as const,
              label: `Critic proof (${critic.scoreBefore.toFixed(1)} → ${critic.scoreAfter.toFixed(1)})`,
            },
          ].map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                style={{
                  padding: "11px 0",
                  fontSize: "13px",
                  fontWeight: isActive ? 600 : 400,
                  color: isActive ? "#161513" : "#575248",
                  background: "transparent",
                  border: "none",
                  borderBottom: isActive
                    ? "2px solid #161513"
                    : "2px solid transparent",
                  cursor: "pointer",
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div
          style={{
            flex: 1,
            overflowY: "auto",
            padding: "20px 22px 32px",
            display: "flex",
            flexDirection: "column",
            gap: "22px",
          }}
        >
          {activeTab === "cuts" && (
            <>
              <section>
                <h3
                  style={{
                    margin: "0 0 12px",
                    fontSize: "14px",
                    fontWeight: 600,
                    color: "#161513",
                  }}
                >
                  Cut frames ({cutItems.length})
                </h3>
                {cutItems.length === 0 ? (
                  <p style={{ margin: 0, fontSize: "13px", color: "#575248" }}>
                    No frames were cut from this archive.
                  </p>
                ) : (
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      borderTop: "1px solid #D8D0C1",
                    }}
                  >
                    {cutItems.map((item) => {
                      const photo = photosById[item.photoId];
                      const src = photo?.thumbUrl || photo?.url || "";
                      return (
                        <div
                          key={item.photoId}
                          style={{
                            display: "grid",
                            gridTemplateColumns: "68px 1fr",
                            gap: "14px",
                            padding: "12px 0",
                            borderBottom: "1px solid #D8D0C1",
                            alignItems: "center",
                          }}
                        >
                          <div
                            style={{
                              width: "68px",
                              height: "54px",
                              background: "#EAE4D6",
                              border: "1px solid #D8D0C1",
                              overflow: "hidden",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <DrawerImage
                              src={src}
                              alt={photo?.fileName || item.photoId}
                              fallbackText="N/A"
                            />
                          </div>

                          <div
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              gap: "4px",
                              minWidth: 0,
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                flexWrap: "wrap",
                                alignItems: "center",
                                gap: "8px",
                              }}
                            >
                              <span
                                style={{
                                  display: "inline-block",
                                  padding: "2px 7px",
                                  fontSize: "12px",
                                  fontWeight: 500,
                                  border: "1px solid #A8261A",
                                  background: "#FDF2F0",
                                  color: "#7A1910",
                                }}
                              >
                                {item.cutReason || "Cut during triage"}
                              </span>
                              <span
                                className="font-mono"
                                style={{ fontSize: "12px", color: "#575248" }}
                              >
                                {photo?.fileName || item.photoId}
                              </span>
                            </div>
                            <p
                              style={{
                                margin: 0,
                                fontSize: "13px",
                                color: "#161513",
                                lineHeight: 1.4,
                              }}
                            >
                              {item.visualSummary}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section>
                <h3
                  style={{
                    margin: "0 0 12px",
                    fontSize: "14px",
                    fontWeight: 600,
                    color: "#161513",
                  }}
                >
                  Spread hero rationales ({decisions.heroSelections.length})
                </h3>
                {decisions.heroSelections.length === 0 ? (
                  <p style={{ margin: 0, fontSize: "13px", color: "#575248" }}>
                    No spread hero rationales recorded for this archive.
                  </p>
                ) : (
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      borderTop: "1px solid #D8D0C1",
                    }}
                  >
                    {decisions.heroSelections.map((sel) => {
                      const photo = photosById[sel.photoId];
                      const src = photo?.thumbUrl || photo?.url || "";
                      const spreadLabel =
                        spreadTitleById[sel.spreadId] || sel.spreadId;
                      return (
                        <button
                          key={`${sel.spreadId}-${sel.photoId}`}
                          type="button"
                          onClick={() => handleJump(sel.spreadId)}
                          style={{
                            display: "grid",
                            gridTemplateColumns: "56px 1fr",
                            gap: "12px",
                            padding: "10px 4px",
                            border: "none",
                            borderBottom: "1px solid #D8D0C1",
                            background: "transparent",
                            textAlign: "left",
                            alignItems: "center",
                            cursor: "pointer",
                            width: "100%",
                          }}
                        >
                          <div
                            style={{
                              width: "56px",
                              height: "44px",
                              background: "#EAE4D6",
                              border: "1px solid #D8D0C1",
                              overflow: "hidden",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <DrawerImage
                              src={src}
                              alt={photo?.fileName || sel.photoId}
                              fallbackText="N/A"
                            />
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div
                              className="font-mono"
                              style={{
                                fontSize: "12px",
                                color: "#575248",
                                textDecoration: "underline",
                                textUnderlineOffset: "3px",
                              }}
                            >
                              {spreadLabel}
                            </div>
                            <div
                              style={{
                                fontSize: "13px",
                                color: "#161513",
                                marginTop: "2px",
                                lineHeight: 1.4,
                              }}
                            >
                              {sel.rationale}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}

          {activeTab === "direction" && (
            <section>
              <h3
                style={{
                  margin: "0 0 12px",
                  fontSize: "14px",
                  fontWeight: 600,
                  color: "#161513",
                }}
              >
                5-part art direction contract
              </h3>
              <div style={{ borderTop: "1px solid #D8D0C1" }}>
                {directionRows.map((row) => (
                  <div
                    key={row.label}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "110px 1fr",
                      gap: "16px",
                      padding: "14px 0",
                      borderBottom: "1px solid #D8D0C1",
                      alignItems: "baseline",
                    }}
                  >
                    <span
                      className="font-mono"
                      style={{
                        fontSize: "12px",
                        fontWeight: 500,
                        color: "#575248",
                      }}
                    >
                      {row.label}
                    </span>
                    <p
                      className="font-serif"
                      style={{
                        margin: 0,
                        fontSize: "15px",
                        lineHeight: 1.5,
                        color: "#161513",
                        fontStyle: "normal",
                      }}
                    >
                      {row.value}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {activeTab === "critic" && (
            <section
              style={{ display: "flex", flexDirection: "column", gap: "18px" }}
            >
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "baseline",
                  justifyContent: "space-between",
                  gap: "12px",
                  paddingBottom: "12px",
                  borderBottom: "1px solid #D8D0C1",
                }}
              >
                <div>
                  <button
                    type="button"
                    onClick={() => handleJump(critic.targetSpreadId)}
                    className="font-mono"
                    style={{
                      padding: 0,
                      border: "none",
                      background: "transparent",
                      fontSize: "12px",
                      color: "#575248",
                      textDecoration: "underline",
                      textUnderlineOffset: "3px",
                      cursor: "pointer",
                    }}
                  >
                    Target spread:{" "}
                    {spreadTitleById[critic.targetSpreadId] ||
                      critic.targetSpreadId}
                  </button>
                  <div
                    style={{
                      marginTop: "4px",
                      fontSize: "16px",
                      fontWeight: 600,
                      color: "#161513",
                    }}
                  >
                    Score {critic.scoreBefore.toFixed(1)} →{" "}
                    {critic.scoreAfter.toFixed(1)} / 10
                  </div>
                </div>

                <span
                  className="font-mono"
                  style={{
                    fontSize: "12px",
                    padding: "4px 8px",
                    border: "1px solid #D8D0C1",
                    background: "#F6F3EC",
                    color: "#161513",
                  }}
                >
                  {critic.iterated
                    ? "Fresh-context pass completed"
                    : "Baseline single pass"}
                </span>
              </div>

              {/* Rendered PNG comparison */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "14px",
                }}
              >
                {[
                  {
                    label: `Before (${critic.scoreBefore.toFixed(1)})`,
                    url: critic.beforeScreenshotUrl,
                  },
                  {
                    label: `After (${critic.scoreAfter.toFixed(1)})`,
                    url: critic.afterScreenshotUrl,
                  },
                ].map((shot) => (
                  <figure
                    key={shot.label}
                    style={{
                      margin: 0,
                      display: "flex",
                      flexDirection: "column",
                      gap: "6px",
                    }}
                  >
                    <figcaption
                      className="font-mono"
                      style={{ fontSize: "12px", color: "#575248" }}
                    >
                      {shot.label}
                    </figcaption>
                    <div
                      style={{
                        border: "1px solid #D8D0C1",
                        background: "#F6F3EC",
                        aspectRatio: "1.414 / 1",
                        overflow: "hidden",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <DrawerImage
                        src={shot.url}
                        alt={shot.label}
                        fallbackText="Visual proof unavailable"
                      />
                    </div>
                  </figure>
                ))}
              </div>

              {/* Findings & Applied fixes */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "16px",
                  paddingTop: "8px",
                  borderTop: "1px solid #D8D0C1",
                }}
              >
                <div>
                  <h4
                    style={{
                      margin: "0 0 8px",
                      fontSize: "13px",
                      fontWeight: 600,
                      color: "#161513",
                    }}
                  >
                    Findings
                  </h4>
                  {critic.findings.length === 0 ? (
                    <p style={{ margin: 0, fontSize: "13px", color: "#575248" }}>
                      No layout defects flagged.
                    </p>
                  ) : (
                    <ul
                      style={{
                        margin: 0,
                        paddingLeft: "18px",
                        fontSize: "13px",
                        lineHeight: 1.45,
                        color: "#161513",
                      }}
                    >
                      {critic.findings.map((f, idx) => (
                        <li key={idx} style={{ marginBottom: "6px" }}>
                          {f}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <h4
                    style={{
                      margin: "0 0 8px",
                      fontSize: "13px",
                      fontWeight: 600,
                      color: "#161513",
                    }}
                  >
                    Applied fixes
                  </h4>
                  {critic.appliedFixes.length === 0 ? (
                    <p style={{ margin: 0, fontSize: "13px", color: "#575248" }}>
                      No automatic edits needed.
                    </p>
                  ) : (
                    <ul
                      style={{
                        margin: 0,
                        paddingLeft: "18px",
                        fontSize: "13px",
                        lineHeight: 1.45,
                        color: "#161513",
                      }}
                    >
                      {critic.appliedFixes.map((fix, idx) => (
                        <li key={idx} style={{ marginBottom: "6px" }}>
                          {fix}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </section>
          )}
        </div>
      </aside>
    </div>
  );
}
