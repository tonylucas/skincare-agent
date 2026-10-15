import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";

import { Button } from "@/components/Button";
import { ErrorText } from "@/components/ErrorText";
import { Fine } from "@/components/Fine";
import { DayScope } from "@/components/routine/DayScope";
import { RoutineEditor } from "@/components/routine/RoutineEditor";
import { TrialSheet } from "@/components/routine/TrialSheet";
import { Screen } from "@/components/Screen";
import { useUndo } from "@/components/UndoToast";
import { useLaunchAnalysis } from "@/hooks/analysisRun";
import { useRoutineVersions } from "@/hooks/useRoutineVersions";
import { useSaveTrial } from "@/hooks/versionMutations";
import { hasActiveProduct } from "@/hooks/homeSummary";
import { DAYS } from "@/lib/days";
import { sameWeek, toWeek, type Scope, type Week } from "@/lib/routine";
import { useDraftState } from "@/lib/routineDraft";
import { currentOf } from "@/lib/versions";

/**
 * V3-A2, a trial apart from the routine, in a sheet over it: /trial starts one from the
 * routine, /trial?version=N reopens a saved trial not yet evaluated. Saving never adopts it.
 */
export default function Trial() {
  const { version } = useLocalSearchParams<{ version?: string }>();
  const replaces = version ? Number(version) : null;
  const versions = useRoutineVersions();
  const { trial, setTrial } = useDraftState();
  const [choice, setChoice] = useState<Scope>("all");
  // Set once saved: the screen is leaving, the draft must not start again behind it.
  const [left, setLeft] = useState(false);
  const saveTrial = useSaveTrial();
  const { launch, starting } = useLaunchAnalysis(router.replace);

  const current = currentOf(versions.data ?? []);
  const reopened = replaces !== null ? versions.data?.find((v) => v.version === replaces) : undefined;
  const from = toWeek(current?.days);
  // What the trial held before these edits: its removals stay shown until saved.
  const saved = toWeek((reopened ?? current)?.days);

  // The draft starts from the reopened trial, or the routine.
  useEffect(() => {
    if (left || !versions.data || trial?.replaces === replaces) return;
    setTrial({ replaces, week: toWeek((reopened ?? current)?.days) });
  }, [left, versions.data, replaces, reopened, current, trial?.replaces, setTrial]);
  // Leaving drops the unsaved draft, by the cross as by a swipe down or the back button.
  useEffect(() => () => setTrial(null), [setTrial]);

  const edit = (next: Week) => setTrial({ replaces, week: next });
  const undo = useUndo(trial?.week ?? from, edit);

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.dismissTo("/routine");
  };

  if (left || !trial || trial.replaces !== replaces) {
    return (
      <View className="flex-1 items-center justify-center bg-bg">
        <ActivityIndicator accessibilityLabel="Chargement de l’essai" />
      </View>
    );
  }

  const week = trial.week;
  const day = choice === "all" ? null : DAYS.find((d) => d.day === choice)!;
  const unchanged = sameWeek(week, from);
  const busy = saveTrial.isPending || starting;

  const save = (then: (version: number) => void) =>
    saveTrial.mutate(
      { days: week, replaces },
      {
        onSuccess: ({ version }) => {
          if (version === null) return;
          setLeft(true);
          setTrial(null);
          then(version);
        },
      },
    );

  return (
    <TrialSheet
      title={replaces ? `Essai V${replaces}` : "Nouvel essai"}
      subtitle={`À partir de la V${current?.version ?? 1}, ta routine actuelle`}
      note="Change des produits ou leur ordre. Ta routine ne bouge pas tant que tu n’adoptes pas cet essai."
      onClose={close}
      closeLabel="Fermer l’essai sans l’enregistrer"
    >
      <Screen
        topInset={false}
        contentClassName="gap-3 pt-4 pb-3"
        footerClassName="border-t border-line bg-bg"
        footer={
          <>
            {undo.toast}
            <ErrorText error={saveTrial.error} />
            {unchanged ? (
              <Fine icon="info" className="pb-1">
                Change au moins un produit ou son ordre pour tester une variante.
              </Fine>
            ) : null}
            <Button
              label="Évaluer cet essai"
              onPress={() => save((v) => launch("review", v))}
              disabled={unchanged || !hasActiveProduct({ version: 0, days: week })}
              loading={busy}
            />
            <Button label="Garder pour plus tard" variant="quiet" onPress={() => save(close)} disabled={unchanged || busy} />
          </>
        }
      >
        <DayScope value={choice} onChange={setChoice} week={week} />
        <RoutineEditor week={week} edit={undo.edit} day={day} saved={saved} from={from} trial />
        <Fine icon="info">
          {`Les différences avec la V${current?.version ?? 1} sont signalées.${day ? "" : " Glisse la poignée pour changer l’ordre."}`}
        </Fine>
      </Screen>
    </TrialSheet>
  );
}
