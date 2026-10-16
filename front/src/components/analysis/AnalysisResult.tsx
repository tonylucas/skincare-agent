import { router } from "expo-router";

import type { StoredAnalysis } from "@/api/types";
import { Button } from "@/components/Button";
import { BackLink } from "@/components/BackLink";
import { Note } from "@/components/Note";
import { Header } from "@/components/Header";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { Verdict } from "@/components/Verdict";
import { useRoutineState } from "@/hooks/routineState";
import { shortDate } from "@/lib/format";
import { evaluatedVersions, selectorCells } from "@/lib/versions";

import { AskField } from "./AskField";
import { ReviewBody } from "./ReviewBody";
import { SymptomsBody } from "./SymptomsBody";
import { TrialActions } from "./TrialActions";
import { VersionSelector } from "./VersionSelector";

/**
 * A stored analysis: V2-Resultat for symptoms, V2-Revue for a review. A trial's evaluation
 * (V2F-05) has no selector, and ends on adopting or abandoning it. `demo` is the example
 * routine's result: none of the account's versions, and it ends on adding one's own.
 */
export function AnalysisResult({ analysis, demo = false }: { analysis: StoredAnalysis; demo?: boolean }) {
  const routine = useRoutineState();
  const { versions } = routine;
  const current = routine.current?.version;
  // Only adopted versions are listed: one missing, once they are loaded, is a trial.
  const trial =
    !demo && !!routine.queries.versions.data && !versions.some((v) => v.version === analysis.routine_version);
  const review = analysis.kind === "review";
  const meta = demo
    ? "Analyse d’une routine d’exemple"
    : trial
    ? "Essai comparé à ta routine actuelle"
    : !review
    ? `Analyse de tes symptômes, routine V${analysis.routine_version}`
    : analysis.baseline_version != null
      ? `Ta routine V${analysis.routine_version}, face aux symptômes notés sur la V${analysis.baseline_version}`
      : `Évaluation de ta routine V${analysis.routine_version}`;
  const evaluated = demo ? [] : evaluatedVersions(routine.analyses, versions);
  const cells = selectorCells(evaluated, current);
  const askChat = () =>
    router.push({
      pathname: "/chat",
      params: { version: String(analysis.routine_version) },
    });
  return (
    <Screen
      header={
        <Header
          back={!trial}
          right={
            <Text variant="cap" className="pr-2">
              {demo ? "Exemple" : shortDate(analysis.created_at)}
            </Text>
          }
        >
          {/* A trial's evaluation is left only by adopting or abandoning it. */}
          {trial ? null : (
            <BackLink
              label="Ma peau"
              onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
            />
          )}
        </Header>
      }
      contentClassName="gap-4 pt-1"
      footer={
        demo ? (
          <Button label="Ajouter mes produits" onPress={() => router.replace("/routine")} />
        ) : trial ? (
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
      {demo ? (
        <Note>
          Une routine fictive, analysée pour l’exemple : rien n’est enregistré. Ajoute tes
          produits pour l’analyse de ta propre peau.
        </Note>
      ) : trial ? null : (
        <VersionSelector entries={evaluated} cells={cells} current={current} selected={analysis.routine_version} />
      )}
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
  );
}
