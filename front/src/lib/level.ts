import i18n from "@/i18n";

export type Tone = "low" | "mid" | "high";

// The API sends Analysis.level (or a trial's Analysis.verdict) as a French word: a code
// here, whatever the app's language. Its colour and its translated label are picked from it.
const LEVELS: Record<string, { tone: Tone; key: "toReview" | "toAdjust" | "healthy" | "worse" | "notBetter" | "better" }> = {
  "À revoir": { tone: "low", key: "toReview" },
  "À ajuster": { tone: "mid", key: "toAdjust" },
  Saine: { tone: "high", key: "healthy" },
  "Moins bien": { tone: "low", key: "worse" },
  "Pas mieux": { tone: "mid", key: "notBetter" },
  Mieux: { tone: "high", key: "better" },
};

export function levelTone(level: string | null | undefined): Tone | null {
  return (level && LEVELS[level]?.tone) || null;
}

/** The level in the app's language; an unknown value is shown as the API sent it. */
export function levelLabel(level: string): string {
  const known = LEVELS[level];
  return known ? i18n.t(`common.levels.${known.key}`) : level;
}
