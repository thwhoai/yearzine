import type { IssuePlan, PhotoAsset, SpreadPlan } from "@/lib/schema";

export interface SpreadUpdatePatch {
  headline?: string;
  subheadline?: string;
  note?: string;
  chapterLabel?: string;
  captionUpdate?: { photoId: string; caption: string };
}

export interface SpreadTemplateProps {
  issue: IssuePlan;
  spread: SpreadPlan;
  photosById: Record<string, PhotoAsset>;
  editable?: boolean;
  onUpdateSpread?: (spreadId: string, patch: SpreadUpdatePatch) => void;
}
