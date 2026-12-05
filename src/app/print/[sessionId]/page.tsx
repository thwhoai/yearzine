import Link from "next/link";

import { DuotoneDefs } from "@/components/DuotoneDefs";
import { SpreadRenderer } from "@/components/templates/SpreadRenderer";
import { PRINT_TRIM_DIMENSIONS } from "@/lib/pdf";
import { printTrimSchema, type PhotoAsset, type PrintTrim } from "@/lib/schema";
import {
  DEMO_SESSION_ID,
  ensureDemoSession,
  getSessionRecord,
} from "@/lib/session-store";

export const dynamic = "force-dynamic";

interface PrintRouteProps {
  params: Promise<{ sessionId: string }>;
  searchParams: Promise<{
    mode?: string;
    spreadId?: string;
    trim?: string;
  }>;
}

function resolveTrim(
  rawTrim: string | undefined,
  fallback: PrintTrim
): PrintTrim {
  const parsed = printTrimSchema.safeParse(rawTrim);
  return parsed.success ? parsed.data : fallback;
}

export default async function PrintSessionPage({
  params,
  searchParams,
}: PrintRouteProps) {
  const { sessionId } = await params;
  const query = await searchParams;
  const mode = query.mode === "spread" ? "spread" : "pdf";

  let session = await getSessionRecord(sessionId);
  if (!session && sessionId === DEMO_SESSION_ID) {
    session = await ensureDemoSession();
  }

  if (!session || !session.bundle) {
    return (
      <main
        style={{
          minHeight: "100vh",
          background: "#FAF8F3",
          color: "#161513",
          padding: "48px 32px",
          fontFamily: "var(--font-sans), system-ui, sans-serif",
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          gap: "12px",
        }}
      >
        <h1 style={{ margin: 0, fontSize: "20px", fontWeight: 600 }}>
          Print bundle not ready
        </h1>
        <p style={{ margin: 0, fontSize: "14px", color: "#575248" }}>
          No generated magazine issue was found for session {sessionId}.
        </p>
        <Link
          href="/"
          style={{
            marginTop: "6px",
            display: "inline-flex",
            alignItems: "center",
            padding: "8px 14px",
            border: "1px solid #161513",
            background: "#161513",
            color: "#FAF8F3",
            fontSize: "13px",
            fontWeight: 500,
            textDecoration: "none",
          }}
        >
          Return to Yearzine Studio
        </Link>
      </main>
    );
  }

  const { bundle } = session;
  const effectiveTrim = resolveTrim(query.trim, bundle.issuePlan.trim);
  const effectiveIssue = {
    ...bundle.issuePlan,
    trim: effectiveTrim,
  };

  const photosById: Record<string, PhotoAsset> = {};
  for (const photo of session.photos) {
    photosById[photo.id] = photo;
  }
  for (const photo of bundle.photos) {
    photosById[photo.id] = photo;
  }

  if (mode === "spread") {
    const targetSpread =
      effectiveIssue.spreads.find((s) => s.id === query.spreadId) ??
      effectiveIssue.spreads[0];

    return (
      <main
        style={{
          minHeight: "100vh",
          background: "#FAF8F3",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "20px",
        }}
      >
        <DuotoneDefs />
        <div style={{ width: "1320px", maxWidth: "100%" }}>
          <SpreadRenderer
            issue={effectiveIssue}
            spread={targetSpread}
            photosById={photosById}
            editable={false}
            includeDuotoneDefs={false}
          />
        </div>
      </main>
    );
  }

  const pageDims = PRINT_TRIM_DIMENSIONS[effectiveTrim];

  return (
    <main
      data-print-trim={effectiveTrim}
      style={{
        background: "#FAF8F3",
        margin: 0,
        padding: 0,
      }}
    >
      <style>{`@page { size: ${pageDims.width} ${pageDims.height}; margin: 0; }`}</style>
      <DuotoneDefs />
      {effectiveIssue.spreads.map((spread) => (
        <div key={spread.id} className="yz-print-spread">
          <SpreadRenderer
            issue={effectiveIssue}
            spread={spread}
            photosById={photosById}
            editable={false}
            includeDuotoneDefs={false}
          />
        </div>
      ))}
    </main>
  );
}
