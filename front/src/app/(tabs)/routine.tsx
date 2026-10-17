import { router, useLocalSearchParams, useNavigation } from "expo-router";
import { useEffect, useState } from "react";
import type { NavigationProp, ParamListBase } from "expo-router/react-navigation";
import { ActivityIndicator, Modal, Text as NativeText, Pressable, View } from "react-native";

import { Button } from "@/components/Button";
import { ErrorText } from "@/components/ErrorText";
import { Header } from "@/components/Header";
import { Icon } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { Note } from "@/components/Note";
import { DayScope } from "@/components/routine/DayScope";
import { FirstLaunch } from "@/components/routine/FirstLaunch";
import { RoutineEditor } from "@/components/routine/RoutineEditor";
import { RoutineList } from "@/components/routine/RoutineList";
import { AnalyseOfferSheet, type SavedRoutine } from "@/components/routine/AnalyseOfferSheet";
import { Screen } from "@/components/Screen";
import { Sheet } from "@/components/Sheet";
import { Text } from "@/components/Text";
import { VersionSelector } from "@/components/VersionSelector";
import { useUndo } from "@/components/UndoToast";
import { useLaunchAnalysis } from "@/hooks/analysisRun";
import { hasActiveProduct, latestAnalysis } from "@/hooks/homeSummary";
import { useOwnedProducts } from "@/hooks/useProducts";
import { useIsMinor, useProfile } from "@/hooks/useProfile";
import { useRoutineState } from "@/hooks/routineState";
import { useRoutineWeek } from "@/hooks/useRoutineWeek";
import { DAYS } from "@/lib/days";
import { shortDate } from "@/lib/format";
import { isEmptyWeek, productChanges, savedDay, type Scope } from "@/lib/routine";

/**
 * Ma routine, read by default (the refonte's A1); « Modifier » opens the editor (A2), whose
 * changes « Enregistrer » stores as one version (A3). A change is tried apart (/trial).
 */
export default function Routine() {
  const { versions, current, stored, week, dirty, stale, edit, save, discard, saving, error } = useRoutineWeek();
  const { analyses } = useRoutineState();
  const profile = useProfile();
  // Under 18: no trial nor analysis offered (the API refuses them anyway).
  const minor = useIsMinor();
  const owned = useOwnedProducts();
  // An unsaved draft (one left in another tab, or a save that failed) keeps the editor open.
  const [editing, setEditing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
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
        setEditing(false);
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

  const editor = editing || dirty;
  const cancel = () => (dirty ? setCancelling(true) : setEditing(false));
  // No change: back to reading, no call. Else the editor stays until the save lands, or fails.
  const finish = () => {
    setEditing(false);
    if (dirty) save((_, before) => setSaved(productChanges(before, week)));
  };

  return (
    <Screen
      bottomInset={false}
      header={
        editor ? (
          <Header
            right={
              <View className="flex-row items-center gap-1">
                <TextButton label="Annuler" tone="text-ink2" onPress={cancel} disabled={saving} />
                <TextButton label="Enregistrer" fill onPress={finish} loading={saving} />
              </View>
            }
          >
            <Text variant="title" numberOfLines={1} className="min-w-0 flex-1">
              Modifier
            </Text>
          </Header>
        ) : (
          <Header
            right={
              <View className="flex-row items-center">
                <TextButton label="Modifier" onPress={() => setEditing(true)} />
                <IconButton icon="history" label="Toutes tes versions" size={22} onPress={() => setHistoryOpen(true)} />
              </View>
            }
          >
            <View className="min-w-0 flex-1">
              <Text variant="title" numberOfLines={1}>Ma routine</Text>
              {analysed ? (
                <Text variant="cap">{`Analysée le ${shortDate(analysed.created_at ?? undefined)}`}</Text>
              ) : current?.adopted_at ? (
                <Text variant="cap">{`Modifiée ${savedDay(current.adopted_at)}, pas encore analysée`}</Text>
              ) : null}
            </View>
          </Header>
        )
      }
      contentClassName={editor ? "gap-3 pt-3 pb-3" : "gap-3.5 pt-4 pb-3"}
      footerClassName="pb-0"
      footer={
        <>
          {undo.toast}
          {editor || minor ? null : (
            <Button label="Essayer un changement" icon="flask" variant="soft" onPress={() => router.push("/trial")} />
          )}
        </>
      }
    >
      {versions.error ? <Note>{versions.error.message}</Note> : null}
      {editor ? (
        <>
          <ErrorText error={error} />
          {stale ? <Note>Ta routine a changé ailleurs pendant tes modifications. Vérifie-la avant d’enregistrer.</Note> : null}
          <Note icon="grip">
            Glisse la poignée pour changer l’ordre. Tout ce que tu changes ici fera une seule nouvelle version.
          </Note>
          <DayScope value={choice} onChange={setChoice} week={week} />
          <RoutineEditor week={week} edit={undo.edit} day={day} saved={stored} />
        </>
      ) : (
        <>
          {adopted ? <Note icon="check">{`C’est ta nouvelle routine. La V${adopted} reste dans ton historique.`}</Note> : null}
          <DayScope value={choice} onChange={setChoice} week={week} />
          <RoutineList week={week} day={day} />
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={owned.data ? `Mes produits, ${owned.data.length}` : "Mes produits"}
            onPress={() => router.push("/products")}
            className="min-h-14 flex-row items-center gap-3 pl-0.5 pr-1.5 active:opacity-70"
          >
            <Icon name="box" size={22} className="text-ink2" />
            <NativeText className="flex-1 font-sans-semibold text-[17px] text-ink">Mes produits</NativeText>
            {owned.data ? (
              <NativeText className="font-sans-medium text-[15px] text-ink2">{owned.data.length}</NativeText>
            ) : null}
            <Icon name="forward" size={20} className="text-ink2" />
          </Pressable>
        </>
      )}
      <VersionSelector
        versions={versions.data ?? []}
        analyses={analyses}
        selected={current?.version}
        onOpen={(a) => router.push({ pathname: "/analysis", params: { id: a.id } })}
        visible={historyOpen || !!history}
        onClose={closeHistory}
      />
      {/* The analysis starts from what is observed, and needs a product to look at; else Ma peau asks first. */}
      {saved && observed && hasActiveProduct(current) && !minor ? (
        <AnalyseOfferSheet saved={saved} onAnalyse={() => launch("symptoms")} onClose={() => setSaved(null)} />
      ) : null}
      {cancelling ? (
        <CancelSheet
          onStay={() => setCancelling(false)}
          onDrop={() => {
            discard();
            setCancelling(false);
            setEditing(false);
          }}
        />
      ) : null}
    </Screen>
  );
}

type TextButtonProps = {
  label: string;
  onPress: () => void;
  /** The mockup's .txtbtn.fill: ink pill, for the action that commits. */
  fill?: boolean;
  tone?: string;
  disabled?: boolean;
  loading?: boolean;
};

/** The mockup's .txtbtn: a header action in words, 44 px high. */
function TextButton({ label, onPress, fill, tone = "text-accent", disabled, loading }: TextButtonProps) {
  const color = fill ? "text-on-ink" : tone;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      disabled={disabled || loading}
      onPress={onPress}
      className={`min-h-11 justify-center rounded-full px-3.5 active:opacity-70 ${fill ? "bg-ink" : ""} ${disabled ? "opacity-40" : ""}`}
    >
      {loading ? (
        <ActivityIndicator className={color} />
      ) : (
        <NativeText className={`font-sans-semibold text-[16px] ${color}`}>{label}</NativeText>
      )}
    </Pressable>
  );
}

/** « Annuler » with changes in progress loses them, so it asks first, as the trial's QuitSheet. */
function CancelSheet({ onStay, onDrop }: { onStay: () => void; onDrop: () => void }) {
  return (
    <Modal transparent animationType="fade" onRequestClose={onStay}>
      <Sheet title="Annuler tes changements ?" onClose={onStay}>
        <Text tone="ink2">Ta routine reste comme elle était. Aucune version n’est créée.</Text>
        <View className="gap-1.5">
          <Button label="Continuer à modifier" onPress={onStay} />
          <Pressable
            accessibilityRole="button"
            onPress={onDrop}
            className="min-h-11 w-full items-center justify-center px-5 active:opacity-70"
          >
            <NativeText className="font-sans-medium text-[16px] text-low">Annuler les changements</NativeText>
          </Pressable>
        </View>
      </Sheet>
    </Modal>
  );
}
