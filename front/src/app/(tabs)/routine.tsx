import { router, useLocalSearchParams, useNavigation } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";

import { Button } from "@/components/Button";
import { Header } from "@/components/Header";
import { IconButton } from "@/components/IconButton";
import { Note } from "@/components/Note";
import { DayScope } from "@/components/routine/DayScope";
import { FirstLaunch } from "@/components/routine/FirstLaunch";
import { RoutineEditor } from "@/components/routine/RoutineEditor";
import { RoutineHistory } from "@/components/routine/RoutineHistory";
import { SaveBar } from "@/components/routine/SaveBar";
import { ProductsButton } from "@/components/routine/ProductsButton";
import { ReviewOfferSheet, type SavedRoutine } from "@/components/routine/ReviewOfferSheet";
import { TrialList } from "@/components/routine/TrialList";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { useUndo } from "@/components/UndoToast";
import { hasActiveProduct } from "@/hooks/homeSummary";
import { useLaunchAnalysis } from "@/hooks/analysisRun";
import { useRoutineState } from "@/hooks/routineState";
import { useRoutineWeek } from "@/hooks/useRoutineWeek";
import { DAYS } from "@/lib/days";
import { longDate } from "@/lib/format";
import { isEmptyWeek, productChanges, type Scope } from "@/lib/routine";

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
  const [choice, setChoice] = useState<Scope>("all");
  const undo = useUndo(week, edit);
  // Leaving the tab goes back to every day: a day must not be edited unawares later on.
  // The tabs' own state only: a sheet opened over Routine (add, trial) keeps the day.
  const navigation = useNavigation();
  useEffect(
    () =>
      navigation.addListener("state", ({ data }) => {
        const { routes, index } = data.state;
        if (routes[index]?.name !== "routine") setChoice("all");
      }),
    [navigation],
  );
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
            <Text variant="title" numberOfLines={1}>Ma routine</Text>
            {dirty ? (
              <Text variant="cap">Modifications non enregistrées</Text>
            ) : current?.adopted_at ? (
              <Text variant="cap">{`V${current.version}, ta routine actuelle depuis le ${longDate(current.adopted_at)}`}</Text>
            ) : null}
          </View>
        </Header>
      }
      contentClassName="gap-3 pt-3 pb-3"
      footerClassName="pb-0"
      footer={
        <>
          {undo.toast}
          {dirty ? (
            <SaveBar
              onCancel={discard}
              onSave={() => save((version, before) => setSaved({ version, ...productChanges(before, week) }))}
              saving={saving}
              error={error}
            />
          ) : (
            <Button label="Tester une variante" icon="flask" variant="soft" onPress={() => router.push("/trial")} />
          )}
        </>
      }
    >
      {versions.error ? <Note>{versions.error.message}</Note> : null}
      {stale ? <Note>Ta routine a changé ailleurs pendant tes modifications. Vérifie-la avant d’enregistrer.</Note> : null}
      <DayScope value={choice} onChange={setChoice} week={week} />
      <RoutineEditor week={week} edit={undo.edit} day={day} saved={stored} />
      <TrialList trials={trials} evaluations={latestOf} />
      <RoutineHistory versions={versions.data ?? []} visible={historyOpen || !!history} onClose={closeHistory} />
      {/* A review needs a symptom analysis to be judged against, and a product to look at. */}
      {saved && baseline && hasActiveProduct(current) ? (
        <ReviewOfferSheet saved={saved} onEvaluate={() => launch("review")} onClose={() => setSaved(null)} />
      ) : null}
    </Screen>
  );
}
