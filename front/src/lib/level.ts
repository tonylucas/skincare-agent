export type Tone = "low" | "mid" | "high";

// The label comes ready-made from the API (Analysis.level): only its colour is picked here.
const LEVEL_TONES: Record<string, Tone> = { "À revoir": "low", "À ajuster": "mid", Saine: "high" };

export function levelTone(level: string | null | undefined): Tone | null {
  return (level && LEVEL_TONES[level]) || null;
}
