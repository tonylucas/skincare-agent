import { router } from "expo-router";
import { View } from "react-native";

import type { StoredAnalysis } from "@/api/types";
import { BackLink } from "@/components/BackLink";
import { Header } from "@/components/Header";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { TrialChip, TrialFrame } from "@/components/routine/TrialChip";
import { Verdict } from "@/components/Verdict";
import { useAnalyses } from "@/hooks/useAnalyses";
import { useRoutineVersions } from "@/hooks/useRoutineVersions";
import { shortDate } from "@/lib/format";
import { currentOf, lastEvaluated } from "@/lib/versions";

import { AskField } from "./AskField";
import { ReviewBody } from "./ReviewBody";
import { SymptomsBody } from "./SymptomsBody";
import { TrialActions } from "./TrialActions";
import { VersionSelector } from "./VersionSelector";

/**
 * A stored analysis: V2-Resultat for symptoms, V2-Revue for a review. A trial's
 * evaluation (V3-A3) is framed as a trial and ends on what to do with it.
 */
export function AnalysisResult({ analysis }: { analysis: StoredAnalysis }) {
  const versions = useRoutineVersions().data ?? [];
  const analyses = useAnalyses().data ?? [];
  const current = currentOf(versions)?.version;
  const version = versions.find((v) => v.version === analysis.routine_version);
  const trial = !!version && !version.adopted_at;
  const review = analysis.kind === "review";
  const subject = trial
    ? `L’essai V${analysis.routine_version}`
    : `Ta routine V${analysis.routine_version}`;
  const meta = !review
    ? `Analyse de tes symptômes, routine V${analysis.routine_version}`
    : analysis.baseline_version != null
      ? `${subject}, face aux symptômes notés sur la V${analysis.baseline_version}`
      : `Évaluation de ${trial ? "l’essai" : "ta routine"} V${analysis.routine_version}`;
  const back = trial ? "Ma routine" : "Ma peau";
  const askChat = () =>
    router.push({
      pathname: "/chat",
      params: { version: String(analysis.routine_version) },
    });
  return (
    <View className="flex-1">
      <Screen
        header={
          <Header
            back
            right={
              <Text variant="cap" className="pr-2">
                {shortDate(analysis.created_at)}
              </Text>
            }
          >
            <BackLink
              label={back}
              onPress={() =>
                router.canGoBack()
                  ? router.back()
                  : router.replace(trial ? "/routine" : "/")
              }
            />
          </Header>
        }
        contentClassName="gap-4 pt-1"
        footer={
          trial ? (
            <TrialActions trial={analysis.routine_version} current={current} />
          ) : (
            <AskField
              label={
                review
                  ? "Poser une question sur cette évaluation"
                  : "Poser une question sur cette analyse"
              }
              onPress={askChat}
            />
          )
        }
        footerClassName="border-t border-line bg-bg"
      >
        <VersionSelector
          entries={lastEvaluated(analyses, versions)}
          current={current}
          selected={analysis.routine_version}
        />
        {trial ? (
          <TrialChip label={`Essai V${analysis.routine_version}`} />
        ) : null}
        <Text variant="cap">{meta}</Text>
        {analysis.headline ? (
          <Text variant="display">{analysis.headline}</Text>
        ) : null}
        <Verdict analysis={analysis} />
        {analysis.summary ? <Text>{analysis.summary}</Text> : null}
        {review ? (
          <ReviewBody analysis={analysis} />
        ) : (
          <SymptomsBody analysis={analysis} />
        )}
      </Screen>
      {trial ? <TrialFrame /> : null}
    </View>
  );
}
