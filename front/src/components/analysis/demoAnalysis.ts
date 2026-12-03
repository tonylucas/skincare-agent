import type { Adjustment, Cause, StoredAnalysis } from "@/api/types";
import i18n from "@/i18n";

// The "Tester avec une routine d'exemple" result: written by hand, never sent to the API.
// The morning lacks a sunscreen on purpose, so the demo has something to catch. Its text
// is in the translation files (analysis.demo); the codes below follow its order.

const ADJUSTMENT_CODES: Pick<Adjustment, "priority" | "moment" | "days">[] = [
  { priority: "haute", moment: "morning", days: [] },
  { priority: "haute", moment: "morning", days: [] },
  { priority: "moyenne", moment: "evening", days: ["tuesday", "friday"] },
  { priority: "basse", moment: "evening", days: [] },
];

const CAUSE_LIKELIHOODS: Cause["likelihood"][] = ["probable", "probable", "possible"];

/** The demo analysis, in the app's language. */
export function demoAnalysis(): StoredAnalysis {
  const text = i18n.t("analysis.demo", { returnObjects: true });
  return {
    id: "demo",
    kind: "symptoms",
    routine_version: 1,
    symptoms: text.symptoms,
    profile: text.profile,
    routine_text: text.routineText.join("\n"),
    score: 4,
    // A code, like the API's: LevelBadge translates it.
    level: "À revoir",
    verdict: null,
    headline: text.headline,
    score_reason: text.scoreReason,
    summary: text.summary,
    adjustments: text.adjustments.map((adjustment, i) => ({ ...ADJUSTMENT_CODES[i], ...adjustment })),
    causes: text.causes.map((cause, i) => ({ ...cause, likelihood: CAUSE_LIKELIHOODS[i] })),
    products: text.products.map((product) => ({
      name: product.name,
      category: "soin",
      key_ingredients: product.keyIngredients,
      notes: product.notes,
    })),
  };
}
