import { router } from "expo-router";

import type { StoredAnalysis } from "@/api/types";
import { Fine } from "@/components/Fine";
import { useAnalyses } from "@/hooks/useAnalyses";

import { AdjustmentList } from "./AdjustmentList";
import { BaselineLink } from "./BaselineLink";
import { CauseList } from "./CauseList";
import { CauseReviewList } from "./CauseReviewList";

/** V2-Revue below the verdict: cause by cause, what it adds, what is left to change. */
export function ReviewBody({ analysis }: { analysis: StoredAnalysis }) {
  const { data: analyses } = useAnalyses();
  const newCauses = analysis.new_causes ?? [];
  // The symptoms analysis this review answers: the latest one on its baseline version.
  const baseline = (analyses ?? [])
    .filter(
      (a) =>
        a.kind === "symptoms" &&
        a.routine_version === analysis.baseline_version &&
        (a.created_at ?? "") < (analysis.created_at ?? ""),
    )
    .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""))[0];
  return (
    <>
      <CauseReviewList reviews={analysis.cause_reviews ?? []}>
        {newCauses.length ? null : (
          <Fine icon="check" iconClassName="text-high">
            Cette routine n’ajoute aucun nouveau problème.
          </Fine>
        )}
      </CauseReviewList>
      {newCauses.length ? <CauseList title="Ce qu’elle ajoute" causes={newCauses} /> : null}
      <AdjustmentList
        title="Ce qu’il reste à changer"
        adjustments={analysis.adjustments ?? []}
      />
      {baseline ? (
        <BaselineLink
          baseline={baseline}
          onPress={() =>
            router.push({
              pathname: "/analysis",
              params: { id: baseline.id },
            })
          }
        />
      ) : null}
      <Fine icon="info" className="pb-5 pt-2">
        Conseils cosmétiques, pas un avis médical.
      </Fine>
    </>
  );
}
