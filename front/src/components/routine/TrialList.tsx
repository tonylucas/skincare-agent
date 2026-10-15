import { router } from "expo-router";
import { Pressable, View } from "react-native";

import type { RoutineVersion, StoredAnalysis } from "@/api/types";
import { fixedTally } from "@/components/analysis/CauseReviewList";
import { Icon } from "@/components/Icon";
import { MiniScore } from "@/components/MiniScore";
import { Plate } from "@/components/Plate";
import { Text } from "@/components/Text";
import { savedAgo } from "@/lib/routine";

import { VersionTag } from "./VersionTag";

type TrialListProps = {
  trials: RoutineVersion[];
  /** The latest analysis of each version. */
  evaluations: Map<number, StoredAnalysis>;
};

/**
 * "Tes essais": variants of the routine, evaluated apart. An evaluated one opens its
 * evaluation, the others reopen in the trial editor.
 */
export function TrialList({ trials, evaluations }: TrialListProps) {
  if (!trials.length) return null;
  return (
    <View className="shrink-0 gap-3 pt-3.5">
      <View className="flex-row items-baseline justify-between">
        <Text variant="head">Tes essais</Text>
        <Text variant="cap" className="tabular-nums">
          {trials.length}
        </Text>
      </View>
      <Text variant="callout" tone="ink2" className="-mt-1.5">
        Des variantes de ta routine, évaluées à part. Ta routine actuelle ne change que si tu choisis d’adopter un essai.
      </Text>
      <Plate>
        {trials.map((trial) => {
          const analysis = evaluations.get(trial.version);
          const title = analysis ? `Essai évalué ${savedAgo(analysis.created_at)}` : "Essai en cours";
          const caption = analysis
            ? analysis.cause_reviews?.length
              ? `Causes : ${fixedTally(analysis.cause_reviews)}`
              : (analysis.headline ?? "")
            : "Pas encore évalué";
          return (
            <Pressable
              key={trial.version}
              accessibilityRole="button"
              accessibilityLabel={`Essai V${trial.version}, ${title}, ${caption}${analysis ? `, ${analysis.score} sur 10` : ""}`}
              onPress={() =>
                analysis
                  ? router.push({ pathname: "/analysis", params: { id: analysis.id, trial: "1" } })
                  : router.push({ pathname: "/trial", params: { version: String(trial.version) } })
              }
              className="min-h-16 flex-row items-center gap-3 px-4 py-3 active:opacity-70"
            >
              <VersionTag version={trial.version} />
              <View className="min-w-0 flex-1 gap-0.5">
                <Text variant="callout" strong>
                  {title}
                </Text>
                <Text variant="cap" numberOfLines={1}>
                  {caption}
                </Text>
              </View>
              {analysis ? (
                <MiniScore score={analysis.score ?? 0} level={analysis.level} />
              ) : (
                <Icon name="forward" size={18} className="text-ink2" />
              )}
            </Pressable>
          );
        })}
      </Plate>
    </View>
  );
}
