import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";

import { Button } from "@/components/Button";
import { DaySelector, type DayChoice } from "@/components/DaySelector";
import { Header } from "@/components/Header";
import { IconButton } from "@/components/IconButton";
import { Note } from "@/components/Note";
import { ChangedDays } from "@/components/routine/ChangedDays";
import { DayLegend } from "@/components/routine/DayLegend";
import { FirstLaunch } from "@/components/routine/FirstLaunch";
import { RoutineEditor } from "@/components/routine/RoutineEditor";
import { RoutineHistory } from "@/components/routine/RoutineHistory";
import { SaveBar } from "@/components/routine/SaveBar";
import { ProductsButton } from "@/components/routine/ProductsButton";
import { ReviewOfferSheet, type SavedRoutine } from "@/components/routine/ReviewOfferSheet";
import { TrialList } from "@/components/routine/TrialList";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { hasActiveProduct } from "@/hooks/homeSummary";
import { useLaunchAnalysis } from "@/hooks/analysisRun";
import { useRoutineState } from "@/hooks/routineState";
import { useRoutineWeek } from "@/hooks/useRoutineWeek";
import { DAYS } from "@/lib/days";
import { capitalize, longDate } from "@/lib/format";
import { changedDays, isEmptyWeek, productChanges } from "@/lib/routine";

/** Ma routine (V3, option A): the current routine in steps, then the trials kept apart. */
export default function Routine() {
  const { versions, current, stored, week, dirty, stale, edit, save, discard, saving, error } = useRoutineWeek();
  const { trials, latestOf, baseline } = useRoutineState();
  const [saved, setSaved] = useState<SavedRoutine | null>(null);
  // The sheet's shortcut to Ma peau's « Évaluer ma routine »: the run opens over Ma peau, where back leads.
  const { launch } = useLaunchAnalysis((href) => {
    router.navigate("/");
    router.push(href);
  });
  const [choice, setChoice] = useState<DayChoice>("all");
  const [historyOpen, setHistoryOpen] = useState(false);
  // /routine?history=1 (from Compte) opens the version history; closing drops the param.
  const { history } = useLocalSearchParams<{ history?: string }>();
  const closeHistory = () => {
    setHistoryOpen(false);
    if (history) router.setParams({ history: undefined });
  };

  if (versions.isPending) {
    return (
      <View className="flex-1 items-center justify-center bg-bg">
        <ActivityIndicator accessibilityLabel="Chargement de ta routine" />
      </View>
    );
  }
  // A draft emptied by hand keeps the editor, so it can still be saved or cancelled.
  if (!versions.error && !dirty && isEmptyWeek(week)) return <FirstLaunch />;

  const day = choice === "all" ? null : DAYS.find((d) => d.day === choice)!;

  return (
    <Screen
      bottomInset={false}
      header={
        <Header
          right={
            <View className="flex-row items-center gap-0.5">
              <ProductsButton />
              <IconButton icon="history" label="Historique des versions" size={22} onPress={() => setHistoryOpen(true)} />
            </View>
          }
        >
          <View className="min-w-0 flex-1">
            <Text variant="title" numberOfLines={1}>{day ? capitalize(day.name) : "Ma routine"}</Text>
            {dirty ? (
              <Text variant="cap">Modifications non enregistrées</Text>
            ) : !day && current?.adopted_at ? (
              <Text variant="cap">{`V${current.version}, ta routine actuelle depuis le ${longDate(current.adopted_at)}`}</Text>
            ) : null}
          </View>
        </Header>
      }
      contentClassName={day ? "gap-3 pt-0.5 pb-3" : "gap-3 pt-3 pb-3"}
      footerClassName="pb-0"
      footer={
        <>
          {dirty ? (
            <SaveBar
              onCancel={discard}
              onSave={() => save((version, before) => setSaved({ version, ...productChanges(before, week) }))}
              saving={saving}
              error={error}
            />
          ) : !day ? (
            <Button label="Tester une variante" icon="flask" variant="soft" onPress={() => router.push("/trial")} />
          ) : null}
          <DaySelector value={choice} onChange={setChoice} changed={changedDays(week)} />
        </>
      }
    >
      {versions.error ? <Note>{versions.error.message}</Note> : null}
      {stale ? <Note>Ta routine a changé ailleurs pendant tes modifications. Vérifie-la avant d’enregistrer.</Note> : null}
      {day ? (
        <Text variant="cap">{`Ta base, plus ce qui change ce jour-là. Touche un produit pour le désactiver le ${day.name}.`}</Text>
      ) : null}
      <RoutineEditor week={week} edit={edit} day={day} saved={stored} />
      {day ? (
        <DayLegend />
      ) : (
        <>
          <ChangedDays week={week} onOpen={setChoice} />
          <TrialList trials={trials} evaluations={latestOf} />
        </>
      )}
      <RoutineHistory versions={versions.data ?? []} visible={historyOpen || !!history} onClose={closeHistory} />
      {/* A review needs a symptom analysis to be judged against, and a product to look at. */}
      {saved && baseline && hasActiveProduct(current) ? (
        <ReviewOfferSheet saved={saved} onEvaluate={() => launch("review")} onClose={() => setSaved(null)} />
      ) : null}
    </Screen>
  );
}
