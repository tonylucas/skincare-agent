import { levelTone } from "@/lib/level";

import { Badge } from "./Badge";

/** Analysis.level as a badge: the text is shown as is, only the colour is picked. */
export function LevelBadge({ level }: { level: string | null | undefined }) {
  if (!level) return null;
  return <Badge label={level} tone={levelTone(level)} />;
}
