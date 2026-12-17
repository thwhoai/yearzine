"use client";

import { useState } from "react";

import { FlatPlanWall, formatSpreadFolio, getSpreadLabel } from "./FlatPlanWall";
import { SpreadRenderer } from "./templates/SpreadRenderer";
import { updateSpread, type SpreadUpdatePatch } from "./templates/types";
import type { IssuePlan, PhotoAsset } from "@/lib/schema";

import styles from "./PublicDemo.module.css";

interface PublicDemoProps {
  sampleIssue: IssuePlan;
  photosById: Record<string, PhotoAsset>;
  keptCount: number;
}

export function PublicDemo({ sampleIssue, photosById, keptCount }: PublicDemoProps) {
  const [issue, setIssue] = useState(sampleIssue);
  const [activeIndex, setActiveIndex] = useState(0);
  const [showFlatPlan, setShowFlatPlan] = useState(false);
  const spread = issue.spreads[activeIndex];

  function handleEdit(spreadId: string, patch: SpreadUpdatePatch) {
    setIssue((current) => ({
      ...current,
      spreads: current.spreads.map((item) =>
        item.id === spreadId ? updateSpread(item, patch) : item,
      ),
    }));
  }

  return (
    <main className={styles.demo}>
      <header className={styles.header}>
        <div>
          <h1 className="font-display">Yearzine</h1>
          <p>Sample issue · {keptCount} of {Object.keys(photosById).length} archive photos kept</p>
        </div>
        <div className={styles.actions}>
          <button
            className="yz-btn"
            type="button"
            aria-pressed={showFlatPlan}
            onClick={() => setShowFlatPlan((visible) => !visible)}
          >
            Flat plan
          </button>
          <button
            className="yz-btn"
            type="button"
            disabled={issue === sampleIssue}
            onClick={() => setIssue(sampleIssue)}
          >
            Reset edits
          </button>
        </div>
      </header>

      <p className={styles.intro}>
        Browse this prebuilt magazine from a public sample archive. Select a headline
        or caption to try editing it. Changes stay in this tab.
      </p>

      {showFlatPlan ? (
        <FlatPlanWall
          issuePlan={issue}
          photosById={photosById}
          activeIndex={activeIndex}
          onSelectSpread={(index) => {
            setActiveIndex(index);
            setShowFlatPlan(false);
          }}
        />
      ) : (
        <>
          <nav className={styles.navigation} aria-label="Spread navigation">
            <button
              className="yz-btn"
              type="button"
              disabled={activeIndex === 0}
              onClick={() => setActiveIndex(activeIndex - 1)}
            >
              Previous spread
            </button>
            <span className="font-mono" role="status">
              {getSpreadLabel(spread, activeIndex)} · {formatSpreadFolio(spread, activeIndex)}
            </span>
            <button
              className="yz-btn"
              type="button"
              disabled={activeIndex === issue.spreads.length - 1}
              onClick={() => setActiveIndex(activeIndex + 1)}
            >
              Next spread
            </button>
          </nav>
          <div className={styles.book}>
            <SpreadRenderer
              key={spread.id}
              issue={issue}
              spread={spread}
              photosById={photosById}
              editable
              onUpdateSpread={handleEdit}
            />
          </div>
        </>
      )}

      <footer className={styles.footer}>
        <a href="/demo-photos/attribution.json">Sample photo credits</a>
        <a href="https://github.com/thwhoai/yearzine/tree/thwhoai/yearzine-demo">Project source</a>
      </footer>
    </main>
  );
}
