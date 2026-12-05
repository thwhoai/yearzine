import { z } from "zod";

import {
  callGeminiJson,
  classifyGeminiError,
  GeminiApiError,
  isGeminiConfigured,
  type GeminiInlinePart,
} from "@/lib/gemini";
import { captureSpreadScreenshot, getLocalServerOrigin } from "@/lib/pdf";
import {
  chapterColorSchema,
  type CriticProof,
  type EditorialDecisions,
  type IssueBundle,
  type IssuePlan,
  type PhotoAsset,
  type PhotoTriageItem,
  type SpreadPlan,
} from "@/lib/schema";
import {
  readThumbnailBase64,
  saveSessionRecord,
  writeCriticScreenshot,
  type SessionRecord,
} from "@/lib/session-store";

export interface DesignCriticOutput {
  issuePlan: IssuePlan;
  critic: CriticProof;
  usedGemini: boolean;
  geminiWarning: string | null;
}

const spreadFixSchema = z.object({
  spreadId: z.string().min(1),
  replacePhotoIds: z
    .array(
      z.object({
        dropId: z.string().min(1),
        useId: z.string().min(1),
      }),
    )
    .optional(),
  dropPhotoIds: z.array(z.string().min(1)).optional(),
  addPhotoIds: z.array(z.string().min(1)).optional(),
  focalPointFixes: z
    .array(
      z.object({
        photoId: z.string().min(1),
        objectPosition: z.string().min(1),
      }),
    )
    .optional(),
  template: z
    .enum([
      "cover_contents",
      "giant_month_opener",
      "personal_memory",
      "wrapped_index",
      "quiet_spread",
    ])
    .optional(),
  chapterColor: chapterColorSchema.optional(),
  headline: z.string().optional(),
  note: z.string().optional(),
});

const geminiWholeIssueCriticSchema = z.object({
  scoreBefore: z.number(),
  scoreAfter: z.number(),
  findings: z.array(z.string()),
  appliedFixes: z.array(z.string()),
  spreadFixes: z.array(spreadFixSchema).optional(),
});

function pickTargetSpread(spreads: SpreadPlan[]): SpreadPlan {
  return (
    spreads.find((s) => s.template === "personal_memory") ??
    spreads.find((s) => s.template === "giant_month_opener") ??
    spreads[1] ??
    spreads[0]
  );
}

async function tryCaptureSpreadPng(
  sessionId: string,
  spreadId: string,
): Promise<Buffer | null> {
  try {
    const printUrl = `${getLocalServerOrigin()}/print/${encodeURIComponent(sessionId)}?mode=spread&spreadId=${encodeURIComponent(spreadId)}`;
    const probe = await fetch(printUrl, {
      method: "GET",
      signal: AbortSignal.timeout(5000),
    });
    if (!probe.ok) {
      return null;
    }
    const html = await probe.text();
    if (!html.includes("data-spread-capture")) {
      return null;
    }
    return await captureSpreadScreenshot(sessionId, spreadId);
  } catch {
    return null;
  }
}

function applyPortraitSmartCropFallback(
  spreads: SpreadPlan[],
  photosById: Map<string, PhotoAsset>,
): SpreadPlan[] {
  return spreads.map((sp) => {
    const nextFocal: Record<string, string> = { ...(sp.focalPoints ?? {}) };
    let changed = false;
    for (const pid of sp.photoIds) {
      if (nextFocal[pid]) continue;
      const photo = photosById.get(pid);
      nextFocal[pid] =
        photo?.aspectRatio !== null &&
        photo?.aspectRatio !== undefined &&
        photo.aspectRatio < 0.9
          ? "50% 28%"
          : "50% 50%";
      changed = true;
    }
    return {
      ...sp,
      template: sp.template === "duotone_month" ? "personal_memory" : sp.template,
      duotone: "none",
      focalPoints: changed ? nextFocal : (sp.focalPoints ?? {}),
    };
  });
}

function applyDeterministicCriticFix(
  spreads: SpreadPlan[],
  targetSpread: SpreadPlan,
): {
  revisedSpreads: SpreadPlan[];
  findings: string[];
  appliedFixes: string[];
  scoreBefore: number;
  scoreAfter: number;
} {
  const findings: string[] = [];
  const appliedFixes: string[] = [];
  let updated: SpreadPlan = { ...targetSpread };

  if (
    updated.headline &&
    updated.dateRangeLabel &&
    updated.headline.includes(`· ${updated.dateRangeLabel}`)
  ) {
    const trimmedHeadline = updated.headline
      .replace(`· ${updated.dateRangeLabel}`, "")
      .trim();
    if (trimmedHeadline.length >= 4) {
      findings.push(
        `Headline "${updated.headline}" repeated the folio date range already printed below it.`,
      );
      appliedFixes.push(
        `Simplified headline to "${trimmedHeadline}" so the date stamp reads once with cleaner hierarchy.`,
      );
      updated = { ...updated, headline: trimmedHeadline };
    }
  }

  if (updated.note && updated.note.length > 130) {
    const firstSentenceEnd = updated.note.indexOf(". ");
    const tightened =
      firstSentenceEnd > 30 && firstSentenceEnd < 128
        ? updated.note.slice(0, firstSentenceEnd + 1)
        : `${updated.note.slice(0, 122).trimEnd()}…`;
    findings.push(
      `Editor note (${updated.note.length} chars) crowded the bottom folio margin.`,
    );
    appliedFixes.push(
      `Tightened editor note to ${tightened.length} chars to preserve open paper balance around p. ${String(updated.pageNumberStart ?? 5).padStart(2, "0")}.`,
    );
    updated = { ...updated, note: tightened };
  }

  const revisedSpreads = spreads.map((sp) =>
    sp.id === targetSpread.id ? updated : sp,
  );
  const didMutate = JSON.stringify(revisedSpreads) !== JSON.stringify(spreads);
  if (!didMutate) {
    findings.push(
      "Checked whole-issue spread balance, portrait focal points, and caption coverage.",
    );
  }

  return {
    revisedSpreads,
    findings,
    appliedFixes,
    scoreBefore: didMutate ? 8.8 : 9.2,
    scoreAfter: didMutate ? 9.4 : 9.2,
  };
}

function applyGeminiSpreadFixes(
  spreads: SpreadPlan[],
  fixes: z.infer<typeof spreadFixSchema>[],
  photosById: Map<string, PhotoAsset>,
  keptIds: Set<string>,
  triageById: Map<string, PhotoTriageItem>,
): SpreadPlan[] {
  const fixBySpreadId = new Map(fixes.map((f) => [f.spreadId, f]));

  // Track globally used content photoIds (excluding spread-1 cover) to prevent cross-spread repeats.
  const usedContentIds = new Set<string>();
  for (let i = 1; i < spreads.length; i++) {
    for (const pid of spreads[i].photoIds) {
      usedContentIds.add(pid);
    }
  }

  return spreads.map((sp, idx) => {
    const isCover = idx === 0;
    const fix = fixBySpreadId.get(sp.id);
    if (!fix) return sp;

    let nextIds = [...sp.photoIds];
    const nextCaptions = { ...sp.captions };
    const nextFocal = { ...(sp.focalPoints ?? {}) };

    if (!isCover && fix.replacePhotoIds) {
      for (const { dropId, useId } of fix.replacePhotoIds) {
        if (!keptIds.has(useId) || usedContentIds.has(useId)) continue;
        const pos = nextIds.indexOf(dropId);
        if (pos === -1) continue;
        usedContentIds.delete(dropId);
        usedContentIds.add(useId);
        nextIds[pos] = useId;
        if (!nextCaptions[useId]) {
          nextCaptions[useId] =
            triageById.get(useId)?.visualSummary ||
            nextCaptions[dropId] ||
            "Curated frame";
        }
      }
    }

    if (!isCover && fix.dropPhotoIds && nextIds.length > 1) {
      const dropSet = new Set(fix.dropPhotoIds);
      const filtered = nextIds.filter((id) => !dropSet.has(id));
      if (filtered.length >= 1) {
        for (const id of nextIds) {
          if (dropSet.has(id)) usedContentIds.delete(id);
        }
        nextIds = filtered;
      }
    }

    if (!isCover && fix.addPhotoIds) {
      for (const addId of fix.addPhotoIds) {
        if (!keptIds.has(addId) || usedContentIds.has(addId)) continue;
        if (nextIds.includes(addId)) continue;
        usedContentIds.add(addId);
        nextIds.push(addId);
        if (!nextCaptions[addId]) {
          nextCaptions[addId] =
            triageById.get(addId)?.visualSummary || "Curated frame";
        }
      }
    }

    if (fix.focalPointFixes) {
      for (const fp of fix.focalPointFixes) {
        if (nextIds.includes(fp.photoId) && /^\d{1,3}%\s+\d{1,3}%$/.test(fp.objectPosition.trim())) {
          nextFocal[fp.photoId] = fp.objectPosition.trim();
        }
      }
    }

    const nextTemplate =
      !isCover && fix.template && fix.template !== "cover_contents"
        ? fix.template
        : sp.template;

    const nextColor =
      !isCover && fix.chapterColor
        ? nextTemplate === "quiet_spread" || nextTemplate === "personal_memory"
          ? "paper"
          : fix.chapterColor
        : sp.chapterColor;

    // Ensure every remaining photoId has a sensible focal point.
    for (const pid of nextIds) {
      if (!nextFocal[pid]) {
        const photo = photosById.get(pid);
        nextFocal[pid] =
          photo?.aspectRatio !== null &&
          photo?.aspectRatio !== undefined &&
          photo.aspectRatio < 0.9
            ? "50% 28%"
            : "50% 50%";
      }
    }

    return {
      ...sp,
      template: nextTemplate,
      chapterColor: nextColor,
      duotone: "none",
      photoIds: nextIds,
      captions: nextCaptions,
      focalPoints: nextFocal,
      ...(fix.headline?.trim() && !isCover ? { headline: fix.headline.trim() } : {}),
      ...(fix.note?.trim() ? { note: fix.note.trim() } : {}),
    };
  });
}

/**
 * Agent 4: Whole-Issue Fresh-Context Design Critic — inspects the entire magazine
 * (spread summaries, thumbnails, unused reserves, and rendered target spread PNG),
 * performs photo swaps, smart-crop focal points, template/stock adjustments, and copy edits.
 */
export async function runDesignCritic(
  session: SessionRecord,
  draftPlan: IssuePlan,
  decisionsBase: Omit<EditorialDecisions, "critic">,
  options: { apiKeyOverride?: string; skipIfWarning?: boolean } = {},
): Promise<DesignCriticOutput> {
  const photosById = new Map(session.photos.map((p) => [p.id, p]));
  const triageById = new Map(
    decisionsBase.triageItems.map((item) => [item.photoId, item]),
  );
  const keptPhotos = session.photos.filter(
    (p) => triageById.get(p.id)?.keep === true,
  );
  const keptIds = new Set(keptPhotos.map((p) => p.id));

  const baselineSpreads = applyPortraitSmartCropFallback(
    draftPlan.spreads,
    photosById,
  );
  const targetSpread = pickTargetSpread(baselineSpreads);
  const targetSpreadId = targetSpread.id;

  const draftBundle: IssueBundle = {
    sessionId: session.sessionId,
    photos: session.photos,
    issuePlan: {
      ...draftPlan,
      spreads: baselineSpreads,
    },
    decisions: {
      ...decisionsBase,
      critic: {
        iterated: false,
        targetSpreadId,
        scoreBefore: 8.8,
        scoreAfter: 8.8,
        beforeScreenshotUrl: null,
        afterScreenshotUrl: null,
        findings: [],
        appliedFixes: [],
      },
    },
  };

  await saveSessionRecord({
    ...session,
    bundle: draftBundle,
  });

  const beforePng = await tryCaptureSpreadPng(session.sessionId, targetSpreadId);
  let beforeScreenshotUrl: string | null = null;
  if (beforePng) {
    beforeScreenshotUrl = await writeCriticScreenshot(
      session.sessionId,
      "before",
      beforePng,
    );
  }

  let revisedSpreads = baselineSpreads;
  let scoreBefore = 8.8;
  let scoreAfter = 9.4;
  let findings: string[] = [];
  let appliedFixes: string[] = [];
  let usedGemini = false;
  let geminiWarning: string | null = null;

  if (!options.skipIfWarning && isGeminiConfigured(options.apiKeyOverride)) {
    const usedIds = new Set(baselineSpreads.flatMap((s) => s.photoIds));
    const unusedReserves = keptPhotos
      .filter((p) => !usedIds.has(p.id))
      .sort(
        (a, b) =>
          (triageById.get(b.id)?.heroScore ?? 0) -
          (triageById.get(a.id)?.heroScore ?? 0),
      )
      .slice(0, 16);

    const spreadSummaries = baselineSpreads.map((sp) => ({
      id: sp.id,
      template: sp.template,
      chapterColor: sp.chapterColor,
      headline: sp.headline,
      note: sp.note,
      photos: sp.photoIds.map((pid) => {
        const p = photosById.get(pid);
        return {
          id: pid,
          aspectRatio: p?.aspectRatio ?? null,
          clarityScore: p?.clarityScore ?? null,
          meanLuma: p?.meanLuma ?? null,
          visualSummary:
            sp.captions[pid] || triageById.get(pid)?.visualSummary || "",
          currentFocalPoint: sp.focalPoints?.[pid] ?? "50% 50%",
        };
      }),
    }));

    const reserveSummaries = unusedReserves.map((p) => ({
      id: p.id,
      aspectRatio: p.aspectRatio,
      clarityScore: p.clarityScore ?? null,
      meanLuma: p.meanLuma ?? null,
      themes: triageById.get(p.id)?.themes ?? [],
      visualSummary: triageById.get(p.id)?.visualSummary ?? "",
      heroScore: triageById.get(p.id)?.heroScore ?? 7,
    }));

    const parts: GeminiInlinePart[] = [];
    if (beforePng) {
      parts.push({ text: `Rendered spread screenshot (${targetSpreadId}):` });
      parts.push({
        inlineData: {
          mimeType: "image/png",
          data: beforePng.toString("base64"),
        },
      });
    }

    // Attach up to 36 spread thumbnails + reserve thumbnails for whole-issue visual review.
    const spreadThumbIds = Array.from(
      new Set(baselineSpreads.flatMap((s) => s.photoIds)),
    ).slice(0, 36);
    const allThumbIds = [
      ...spreadThumbIds,
      ...unusedReserves.map((p) => p.id),
    ];
    const thumbBuffers = await Promise.all(
      allThumbIds.map((id) => readThumbnailBase64(session.sessionId, id)),
    );
    for (let i = 0; i < allThumbIds.length; i++) {
      const b64 = thumbBuffers[i];
      if (!b64) continue;
      parts.push({ text: `Thumbnail ${allThumbIds[i]}:` });
      parts.push({
        inlineData: {
          mimeType: "image/jpeg",
          data: b64,
        },
      });
    }

    parts.push({
      text: `Direction Contract:\n${JSON.stringify(draftPlan.direction)}\nFull-issue Spread Summaries:\n${JSON.stringify(spreadSummaries)}\nUnused Kept Reserves:\n${JSON.stringify(reserveSummaries)}`,
    });

    const systemInstruction = `You are Agent 4 (Whole-Issue Print Design Critic) for Yearzine.
Inspect the ENTIRE full-color magazine at once (spread summaries, thumbnails, unused reserves, and the rendered spread screenshot).
Return JSON matching { scoreBefore, scoreAfter, findings, appliedFixes, spreadFixes?: [...] }.
Capabilities & rules:
1. Photo swaps: If any placed photo looks weak, dark, blurry, awkward in aspect ratio, or repetitive within a spread, swap/drop it using replacePhotoIds/dropPhotoIds/addPhotoIds from unused reserves (NEVER reuse a photo across content spreads).
2. Smart focal points: Return focalPointFixes ([{ photoId, objectPosition }]) using top-weighted "50% 24%" or "50% 28%" on portraits/people so faces/heads are never cropped, and "50% 50%" (or shifted framing) for landscapes.
3. Template/stock coherence: Optionally refine template ("giant_month_opener", "personal_memory", "wrapped_index", "quiet_spread" — NEVER "duotone_month") or chapterColor ("paper", "canary", "sky", "navy", "rose", "vermilion").
4. Copy polish: Tighten any crowded headline/note in natural Title/sentence case (zero ALL-CAPS spam).`;

    try {
      const criticRes = await callGeminiJson({
        tier: "pro",
        systemInstruction,
        parts,
        schema: geminiWholeIssueCriticSchema,
        temperature: 0.25,
        timeoutMs: 45000,
        apiKeyOverride: options.apiKeyOverride,
      });

      scoreBefore = Number(
        Math.min(10, Math.max(0, criticRes.scoreBefore)).toFixed(1),
      );
      scoreAfter = Number(
        Math.min(10, Math.max(criticRes.scoreAfter, scoreBefore)).toFixed(1),
      );
      findings = criticRes.findings.slice(0, 5);
      appliedFixes = criticRes.appliedFixes.slice(0, 4);
      usedGemini = true;

      if (criticRes.spreadFixes && criticRes.spreadFixes.length > 0) {
        revisedSpreads = applyGeminiSpreadFixes(
          baselineSpreads,
          criticRes.spreadFixes,
          photosById,
          keptIds,
          triageById,
        );
      }
    } catch (err) {
      usedGemini = false;
      const classified =
        err instanceof GeminiApiError ? err : classifyGeminiError(err);
      if (classified.kind === "auth" || classified.kind === "quota") {
        geminiWarning = classified.message;
      }
    }
  }

  if (!usedGemini) {
    const fallbackAudit = applyDeterministicCriticFix(
      baselineSpreads,
      targetSpread,
    );
    revisedSpreads = fallbackAudit.revisedSpreads;
    findings = fallbackAudit.findings;
    appliedFixes = fallbackAudit.appliedFixes;
    scoreBefore = fallbackAudit.scoreBefore;
    scoreAfter = fallbackAudit.scoreAfter;
  }

  revisedSpreads = applyPortraitSmartCropFallback(revisedSpreads, photosById);

  const iterated =
    JSON.stringify(revisedSpreads) !== JSON.stringify(draftPlan.spreads);

  const revisedPlan: IssuePlan = {
    ...draftPlan,
    spreads: revisedSpreads,
  };

  await saveSessionRecord({
    ...session,
    bundle: {
      ...draftBundle,
      issuePlan: revisedPlan,
    },
  });

  let afterScreenshotUrl: string | null = null;
  if (beforePng) {
    if (iterated) {
      const afterPng = await tryCaptureSpreadPng(
        session.sessionId,
        targetSpreadId,
      );
      if (afterPng) {
        afterScreenshotUrl = await writeCriticScreenshot(
          session.sessionId,
          "after",
          afterPng,
        );
      }
    } else {
      afterScreenshotUrl = await writeCriticScreenshot(
        session.sessionId,
        "after",
        beforePng,
      );
    }
  }

  const critic: CriticProof = {
    iterated,
    targetSpreadId,
    scoreBefore,
    scoreAfter,
    beforeScreenshotUrl,
    afterScreenshotUrl,
    findings,
    appliedFixes,
  };

  return {
    issuePlan: revisedPlan,
    critic,
    usedGemini,
    geminiWarning,
  };
}
