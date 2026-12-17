import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Metadata } from "next";

import attribution from "../../public/demo-photos/attribution.json";
import { PublicDemo } from "@/components/PublicDemo";
import { buildBaselineIssueBundle } from "@/lib/pipeline/baseline-planner";
import { DEMO_SESSION_ID, ingestBundledDemoPhotos } from "@/lib/session-store";

export const metadata: Metadata = {
  title: "Yearzine — Sample Issue",
  description: "Explore and edit a sample photo magazine in your browser.",
};

export default async function DemoPage() {
  const directory = await mkdtemp(join(tmpdir(), "yearzine-public-demo-"));
  try {
    const photos = await ingestBundledDemoPhotos(
      attribution.map(({ file }) => file),
      directory,
    );
    if (photos.length !== attribution.length) {
      throw new Error("The sample archive could not be read in full.");
    }

    const { issuePlan, decisions } = await buildBaselineIssueBundle(
      { sessionId: DEMO_SESSION_ID, isDemo: true, photos, bundle: null },
      { persist: false },
    );
    const photosById = Object.fromEntries(
      photos.map((photo) => [photo.id, { ...photo, thumbUrl: photo.url }]),
    );

    return (
      <PublicDemo
        sampleIssue={issuePlan}
        photosById={photosById}
        keptCount={decisions.totalKept}
      />
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
