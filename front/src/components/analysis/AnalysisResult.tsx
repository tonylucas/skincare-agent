import { router } from "expo-router";

import type { StoredAnalysis } from "@/api/types";
import { Button } from "@/components/Button";
import { BackLink } from "@/components/BackLink";
import { Note } from "@/components/Note";
import { Header } from "@/components/Header";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { TrialSheet } from "@/components/routine/TrialSheet";
import { Verdict } from "@/components/Verdict";
import { useRoutineState } from "@/hooks/routineState";
import { shortDate } from "@/lib/format";
import { lastEvaluated } from "@/lib/versions";

import { AskField } from "./AskField";
import { ReviewBody } from "./ReviewBody";
import { SymptomsBody } from "./SymptomsBody";
import { TrialActions } from "./TrialActions";
import { VersionSelector } from "./VersionSelector";

/**
 * A stored analysis: V2-Resultat for symptoms, V2-Revue for a review. A trial's
 * evaluation (V3-A3) opens in a trial's sheet and ends on what to do with it. `demo` is the
 * example routine's result: none of the account's versions, and it ends on adding one's own.
 */
export function AnalysisResult({ analysis, demo = false }: { analysis: StoredAnalysis; demo?: boolean }) {
  const routine = useRoutineState();
  const { versions } = routine;
  const current = routine.current?.version;
  const version = versions.find((v) => v.version === analysis.routine_version);
  const trial = !demo && !!version && !version.adopted_at;
  const review = analysis.kind === "review";
  const subject = trial
    ? `L’essai V${analysis.routine_version}`
    : `Ta routine V${analysis.routine_version}`;
  const meta = demo
    ? "Analyse d’une routine d’exemple"
    : !review
    ? `Analyse de tes symptômes, routine V${analysis.routine_version}`
    : analysis.baseline_version != null
      ? `${subject}, face aux symptômes notés sur la V${analysis.baseline_version}`
      : `Évaluation de ${trial ? "l’essai" : "ta routine"} V${analysis.routine_version}`;
  const askChat = () =>
    router.push({
      pathname: "/chat",
      params: { version: String(analysis.routine_version) },
    });
  const screen = (
    <Screen
      topInset={!trial}
      header={
        trial ? undefined : (
          <Header
            back
            right={
              <Text variant="cap" className="pr-2">
                {demo ? "Exemple" : shortDate(analysis.created_at)}
              </Text>
            }
          >
            <BackLink
              label="Ma peau"
              onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
            />
          </Header>
        )
      }
      contentClassName={trial ? "gap-4 pt-4" : "gap-4 pt-1"}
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
      ) : (
        <VersionSelector
          entries={lastEvaluated(routine.analyses, versions)}
          current={current}
          selected={analysis.routine_version}
        />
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
  return trial ? (
    <TrialSheet
      title={`Essai V${analysis.routine_version}`}
      subtitle={current ? `Évalué face à la V${current}, ta routine actuelle` : "Évalué à part de ta routine"}
      onClose={() => (router.canGoBack() ? router.back() : router.replace("/routine"))}
      closeLabel="Fermer et revenir à ma routine"
    >
      {screen}
    </TrialSheet>
  ) : (
    screen
  );
}
