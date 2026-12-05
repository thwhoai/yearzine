"use client";

import { useId } from "react";

import { DuotoneDefs } from "@/components/DuotoneDefs";

import { CoverContentsSpread } from "./CoverContentsSpread";
import { DuotoneMonthSpread } from "./DuotoneMonthSpread";
import { GiantMonthOpenerSpread } from "./GiantMonthOpenerSpread";
import { PersonalMemorySpread } from "./PersonalMemorySpread";
import { QuietSpread } from "./QuietSpread";
import type { SpreadTemplateProps } from "./types";
import { WrappedIndexSpread } from "./WrappedIndexSpread";

interface SpreadRendererProps extends SpreadTemplateProps {
  /** Include SVG duotone filter defs once inside the viewer. */
  includeDuotoneDefs?: boolean;
}

/**
 * Renders one 2-page magazine spread wrapped in the physical 3-sheet paper stack,
 * center spine shadow crease, and 3% paper-fiber micro-grain overlay.
 */
export function SpreadRenderer({
  issue,
  spread,
  photosById,
  editable = false,
  onUpdateSpread,
  includeDuotoneDefs = true,
}: SpreadRendererProps) {
  const rawId = useId();
  const grainFilterId = `yz-paper-grain-${rawId.replace(/:/g, "")}`;

  const templateProps: SpreadTemplateProps = {
    issue,
    spread,
    photosById,
    editable,
    onUpdateSpread,
  };

  const renderSpreadBody = () => {
    switch (spread.template) {
      case "cover_contents":
        return <CoverContentsSpread {...templateProps} />;
      case "giant_month_opener":
        return <GiantMonthOpenerSpread {...templateProps} />;
      case "personal_memory":
        return <PersonalMemorySpread {...templateProps} />;
      case "duotone_month":
        return <DuotoneMonthSpread {...templateProps} />;
      case "wrapped_index":
        return <WrappedIndexSpread {...templateProps} />;
      case "quiet_spread":
        return <QuietSpread {...templateProps} />;
    }
  };

  return (
    <div className="yz-book-stack">
      {includeDuotoneDefs && <DuotoneDefs />}
      <div
        className={`yz-spread yz-theme-${spread.chapterColor}`}
        data-trim={issue.trim}
        data-film={issue.filmStock ?? "portra_50"}
        data-spread-capture="true"
      >
        {renderSpreadBody()}
        <div className="yz-spread-gutter" aria-hidden="true" />
        <svg
          className="yz-paper-grain"
          aria-hidden="true"
          width="100%"
          height="100%"
        >
          <filter id={grainFilterId}>
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.82"
              numOctaves="3"
              stitchTiles="stitch"
            />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width="100%" height="100%" filter={`url(#${grainFilterId})`} />
        </svg>
      </div>
    </div>
  );
}
