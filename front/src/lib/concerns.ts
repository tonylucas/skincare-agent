import type { components } from "@/api/schema";
import i18n from "@/i18n";

export type Concern = NonNullable<components["schemas"]["ContextIn"]["concerns"]>[number];

/** The chips of "Ce que tu observes", in display order (models.CONCERN_LABELS). */
export const CONCERNS: readonly Concern[] = [
  "breakouts",
  "blackheads",
  "shine",
  "redness",
  "tightness",
  "stinging",
  "peeling",
  "dry_patches",
  "dull",
];

/** "Boutons": a concern code's label, in the app's language. */
export const concernLabel = (concern: Concern) => i18n.t(`common.concerns.${concern}`);

const labels = (concerns: readonly string[]) =>
  CONCERNS.filter((concern) => concerns.includes(concern)).map(concernLabel);

/**
 * The text the analysis keeps as its symptoms: the API's `describe_symptoms`, rebuilt
 * here to tell whether the latest analysis already covers what is saved. Always with the
 * French labels the API writes, whatever the app's language.
 */
export function describeSymptoms(concerns: readonly string[], note: string): string {
  const french = i18n.getFixedT("fr-FR");
  const chips = CONCERNS.filter((concern) => concerns.includes(concern)).map((concern) => french(`common.concerns.${concern}`));
  return [chips.join(", "), note.trim()].filter(Boolean).join("\n");
}

/** The home row's summary: "Boutons, points noirs, et une précision". */
export function summarizeObserved(concerns: readonly string[], note: string): string {
  const [first, ...rest] = labels(concerns);
  const chips = first ? [first, ...rest.map((label) => label.toLocaleLowerCase(i18n.language))].join(", ") : "";
  if (!note.trim()) return chips;
  return chips ? i18n.t("home.observed.withNote", { chips }) : note.trim();
}
