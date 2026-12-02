import { levelLabel, levelTone } from "@/lib/level";

import { Badge } from "./Badge";

/** Analysis.level as a badge, in the app's language, coloured by the level. */
export function LevelBadge({ level }: { level: string | null | undefined }) {
  if (!level) return null;
  return <Badge label={levelLabel(level)} tone={levelTone(level)} />;
}
