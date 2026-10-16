import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import type { StoredAnalysis } from "@/api/types";
import { Button } from "@/components/Button";
import { BackLink } from "@/components/BackLink";
import { IconButton } from "@/components/IconButton";
import { Note } from "@/components/Note";
import { Header } from "@/components/Header";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { Verdict } from "@/components/Verdict";
import { useRoutineState } from "@/hooks/routineState";
import { shortDate } from "@/lib/format";
import { evaluatedVersions } from "@/lib/versions";

import { AskField } from "./AskField";
import { ReviewBody } from "./ReviewBody";
import { SymptomsBody } from "./SymptomsBody";
import { TrialActions } from "./TrialActions";
import { VersionSelector } from "./VersionSelector";

/**
 * A stored analysis: V2F-Resultat for symptoms, V2-Revue for a review. A trial's evaluation
 * (V2F-05) has no versions, and ends on adopting or abandoning it. `demo` is the example
 * routine's result: none of the account's versions, and it ends on adding one's own.
 */
export function AnalysisResult({ analysis, demo = false }: { analysis: StoredAnalysis; demo?: boolean }) {
  const routine = useRoutineState();
  const [versionsOpen, setVersionsOpen] = useState(false);
  const { versions } = routine;
  const current = routine.current?.version;
  // Only adopted versions are listed: one missing, once they are loaded, is a trial.
  const trial =
    !demo && !!routine.queries.versions.data && !versions.some((v) => v.version === analysis.routine_version);
  const review = analysis.kind === "review";
  // A symptoms result opens on its headline; a review or a trial says what it compares.
  const meta = trial
    ? "Essai comparé à ta routine actuelle"
    : analysis.baseline_version != null
      ? `Ta routine V${analysis.routine_version}, face aux symptômes notés sur la V${analysis.baseline_version}`
      : `Évaluation de ta routine V${analysis.routine_version}`;
  const withVersions = !demo && !trial;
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
            <View className="flex-row items-center gap-0.5">
              <Text variant="cap" className={withVersions ? "" : "pr-2"}>
                {demo ? "Exemple" : shortDate(analysis.created_at)}
              </Text>
              {withVersions ? (
                <IconButton icon="history" label="Toutes tes versions" size={22} onPress={() => setVersionsOpen(true)} />
              ) : null}
            </View>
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
      contentClassName="gap-4 pt-2"
      footer={
        demo ? (
          <Button label="Ajouter mes produits" onPress={() => router.replace("/routine")} />
        ) : trial ? (
          <TrialActions trial={analysis.routine_version} current={current} />
        ) : (
          <AskField
            label={review ? "Poser une question sur cette évaluation" : "Poser une question"}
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
      ) : null}
      {review || trial ? <Text variant="cap">{meta}</Text> : null}
      {analysis.headline ? (
        <Text variant="display">{analysis.headline}</Text>
      ) : null}
      <Verdict analysis={analysis} />
      {review && analysis.summary ? <Text>{analysis.summary}</Text> : null}
      {review ? (
        <ReviewBody analysis={analysis} />
      ) : (
        <SymptomsBody key={analysis.id} analysis={analysis} />
      )}
      {withVersions ? (
        <VersionSelector
          entries={evaluatedVersions(routine.analyses, versions)}
          current={current}
          selected={analysis.routine_version}
          visible={versionsOpen}
          onClose={() => setVersionsOpen(false)}
        />
      ) : null}
    </Screen>
  );
}
