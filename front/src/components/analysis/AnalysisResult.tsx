import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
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
import { VersionSelector } from "@/components/VersionSelector";
import { useRoutineState } from "@/hooks/routineState";
import { shortDate } from "@/lib/format";

import { AskField } from "./AskField";
import { ComparisonBody } from "./ComparisonBody";
import { SymptomsBody } from "./SymptomsBody";
import { TrialActions } from "./TrialActions";

/**
 * A stored analysis, V2F-Resultat (a review of the routine too). A trial's comparison
 * (V2F-05) has its verdict against the routine, no versions, and ends on adopting or
 * abandoning it. `demo` is the example
 * routine's result: none of the account's versions, and it ends on adding one's own.
 */
export function AnalysisResult({ analysis, demo = false }: { analysis: StoredAnalysis; demo?: boolean }) {
  const { t } = useTranslation();
  const routine = useRoutineState();
  const [versionsOpen, setVersionsOpen] = useState(false);
  const { versions } = routine;
  const current = routine.current?.version;
  // Only adopted versions are listed: one missing, once they are loaded, is a trial.
  const trial =
    !demo && !!routine.queries.versions.data && !versions.some((v) => v.version === analysis.routine_version);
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
                {demo ? t("analysis.result.example") : shortDate(analysis.created_at)}
              </Text>
              {withVersions ? (
                <IconButton icon="history" label={t("analysis.result.allVersions")} size={22} onPress={() => setVersionsOpen(true)} />
              ) : null}
            </View>
          }
        >
          {/* A trial's evaluation is left only by adopting or abandoning it. */}
          {trial ? null : (
            <BackLink
              label={t("analysis.mySkin")}
              onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
            />
          )}
        </Header>
      }
      contentClassName="gap-4 pt-2"
      footer={
        demo ? (
          <Button label={t("analysis.result.addMyProducts")} onPress={() => router.replace("/routine")} />
        ) : trial ? (
          <TrialActions trial={analysis.routine_version} current={current} />
        ) : (
          <AskField label={t("analysis.result.askQuestion")} onPress={askChat} />
        )
      }
      footerClassName="border-t border-line bg-bg"
    >
      {demo ? (
        <Note>{t("analysis.result.demoNote")}</Note>
      ) : null}
      {trial ? <Text variant="cap">{t("analysis.trialCompared")}</Text> : null}
      {analysis.headline ? (
        <Text variant="display">{analysis.headline}</Text>
      ) : null}
      <Verdict analysis={analysis} compared={trial} />
      {analysis.score_reason ? <Text variant="cap">{analysis.score_reason}</Text> : null}
      {trial ? (
        <ComparisonBody analysis={analysis} />
      ) : (
        <SymptomsBody key={analysis.id} analysis={analysis} />
      )}
      {withVersions ? (
        <VersionSelector
          versions={versions}
          analyses={routine.analyses}
          selected={analysis.routine_version}
          onOpen={(a) => a.routine_version !== analysis.routine_version && router.setParams({ id: a.id })}
          visible={versionsOpen}
          onClose={() => setVersionsOpen(false)}
        />
      ) : null}
    </Screen>
  );
}
