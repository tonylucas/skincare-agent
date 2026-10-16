import type { components } from "@/api/schema";

export type Concern = NonNullable<components["schemas"]["ContextIn"]["concerns"]>[number];

/** The chips of "Ce que tu observes", in display order (models.CONCERN_LABELS). */
export const CONCERNS: { key: Concern; label: string }[] = [
  { key: "breakouts", label: "Boutons" },
  { key: "blackheads", label: "Points noirs" },
  { key: "shine", label: "Peau qui brille" },
  { key: "redness", label: "Rougeurs" },
  { key: "tightness", label: "Tiraillements" },
  { key: "stinging", label: "Picotements, brûlures" },
  { key: "peeling", label: "Peau qui pèle" },
  { key: "dry_patches", label: "Zones sèches" },
  { key: "dull", label: "Teint terne" },
];

const labels = (concerns: readonly string[]) =>
  CONCERNS.filter((c) => concerns.includes(c.key)).map((c) => c.label);

/**
 * The text the analysis keeps as its symptoms: the API's `describe_symptoms`, rebuilt
 * here to tell whether the latest analysis already covers what is saved.
 */
export function describeSymptoms(concerns: readonly string[], note: string): string {
  return [labels(concerns).join(", "), note.trim()].filter(Boolean).join("\n");
}

/** The home row's summary: "Boutons, points noirs, et une précision". */
export function summarizeObserved(concerns: readonly string[], note: string): string {
  const [first, ...rest] = labels(concerns);
  const chips = first ? [first, ...rest.map((l) => l.toLowerCase())].join(", ") : "";
  if (!note.trim()) return chips;
  return chips ? `${chips}, et une précision` : note.trim();
}
