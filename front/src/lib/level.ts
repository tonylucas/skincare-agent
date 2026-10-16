export type Tone = "low" | "mid" | "high";

// The label comes ready-made from the API (Analysis.level, or a trial's Analysis.verdict):
// only its colour is picked here.
const LEVEL_TONES: Record<string, Tone> = {
  "À revoir": "low",
  "À ajuster": "mid",
  Saine: "high",
  "Moins bien": "low",
  "Pas mieux": "mid",
  Mieux: "high",
};

export function levelTone(level: string | null | undefined): Tone | null {
  return (level && LEVEL_TONES[level]) || null;
}
