import { router, useLocalSearchParams, useNavigation } from "expo-router";
import { useEffect, useState } from "react";
import type { NavigationProp, ParamListBase } from "expo-router/react-navigation";
import { ActivityIndicator, View } from "react-native";

import { Button } from "@/components/Button";
import { CurrentTag } from "@/components/CurrentTag";
import { Header } from "@/components/Header";
import { IconButton } from "@/components/IconButton";
import { Note } from "@/components/Note";
import { DayScope } from "@/components/routine/DayScope";
import { FirstLaunch } from "@/components/routine/FirstLaunch";
import { RoutineEditor } from "@/components/routine/RoutineEditor";
import { SaveBar } from "@/components/routine/SaveBar";
import { ProductsButton } from "@/components/routine/ProductsButton";
import { AnalyseOfferSheet, type SavedRoutine } from "@/components/routine/AnalyseOfferSheet";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { VersionSelector } from "@/components/VersionSelector";
import { useUndo } from "@/components/UndoToast";
import { useLaunchAnalysis } from "@/hooks/analysisRun";
import { hasActiveProduct, latestAnalysis } from "@/hooks/homeSummary";
import { useProfile } from "@/hooks/useProfile";
import { useRoutineState } from "@/hooks/routineState";
import { useRoutineWeek } from "@/hooks/useRoutineWeek";
import { DAYS } from "@/lib/days";
import { shortDate } from "@/lib/format";
import { isEmptyWeek, productChanges, savedAgo, type Scope } from "@/lib/routine";

/** Ma routine: the current routine in steps; a change is tried apart (/trial). */
export default function Routine() {
  const { versions, current, stored, week, dirty, stale, edit, save, discard, saving, error } = useRoutineWeek();
  const { analyses } = useRoutineState();
  const profile = useProfile();
  const [saved, setSaved] = useState<SavedRoutine | null>(null);
  // The sheet's shortcut to Ma peau's « Analyser ma peau »: the run opens over Ma peau, where back leads.
  const { launch } = useLaunchAnalysis((href) => {
    router.navigate("/");
    router.push(href);
  });
  const [choice, setChoice] = useState<Scope>("all");
  const undo = useUndo(week, edit);
  // Leaving the tab goes back to every day: a day must not be edited unawares later on.
  // The tabs' own state only: a sheet opened over Routine (add, trial) keeps the day.
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  useEffect(
    () =>
      navigation.addListener("state", ({ data }) => {
        const { routes, index } = data.state;
        if (routes[index]?.name === "routine") return;
        setChoice("all");
        // setParams fires "state" again: only when there is something to clear, or it loops.
        const params = routes.find((r) => r.name === "routine")?.params as { adopted?: string } | undefined;
        if (params?.adopted) navigation.setParams({ adopted: undefined });
      }),
    [navigation],
  );
  const [historyOpen, setHistoryOpen] = useState(false);
  // /routine?history=1 (from Compte) opens the version history; closing drops the param.
  // /routine?adopted=<n> (after adopting a trial, V2F-06) says so until the tab is left.
  const { history, adopted } = useLocalSearchParams<{ history?: string; adopted?: string }>();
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
  const observed = !!profile.data && (profile.data.concerns.length > 0 || !!profile.data.symptoms.trim());
  // An adopted trial was compared before its adoption: that review does not make it "analysée".
  const analysed =
    current &&
    latestAnalysis(
      analyses.filter((a) => a.routine_version === current.version && (a.created_at ?? "") > (current.adopted_at ?? "")),
    );

  return (
    <Screen
      bottomInset={false}
      header={
        <Header
          right={
            <View className="flex-row items-center gap-0.5">
              <ProductsButton />
              <IconButton icon="history" label="Toutes tes versions" size={22} onPress={() => setHistoryOpen(true)} />
            </View>
          }
        >
          <View className="min-w-0 flex-1">
            <Text variant="title" numberOfLines={1}>Ma routine</Text>
            {dirty ? (
              <Text variant="cap">Modifications non enregistrées</Text>
            ) : current?.adopted_at ? (
              <View className="flex-row items-center gap-[5px]">
                <Text variant="cap" numberOfLines={1} className="shrink">
                  {analysed
                    ? `V${current.version}, analysée le ${shortDate(analysed.created_at ?? undefined)}`
                    : `V${current.version}, adoptée ${savedAgo(current.adopted_at)}`}
                </Text>
                <CurrentTag />
              </View>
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
            <Button label="Essayer un changement" icon="flask" variant="soft" onPress={() => router.push("/trial")} />
          )}
        </>
      }
    >
      {versions.error ? <Note>{versions.error.message}</Note> : null}
      {adopted && !dirty ? (
        <Note icon="check">{`C’est ta nouvelle routine. La V${adopted} reste dans ton historique.`}</Note>
      ) : null}
      {stale ? <Note>Ta routine a changé ailleurs pendant tes modifications. Vérifie-la avant d’enregistrer.</Note> : null}
      <DayScope value={choice} onChange={setChoice} week={week} />
      <RoutineEditor week={week} edit={undo.edit} day={day} saved={stored} />
      <VersionSelector
        versions={versions.data ?? []}
        analyses={analyses}
        selected={current?.version}
        onOpen={(a) => router.push({ pathname: "/analysis", params: { id: a.id } })}
        visible={historyOpen || !!history}
        onClose={closeHistory}
      />
      {/* The analysis starts from what is observed, and needs a product to look at; else Ma peau asks first. */}
      {saved && observed && hasActiveProduct(current) ? (
        <AnalyseOfferSheet saved={saved} onAnalyse={() => launch("symptoms")} onClose={() => setSaved(null)} />
      ) : null}
    </Screen>
  );
}
