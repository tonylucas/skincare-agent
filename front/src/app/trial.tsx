import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, Text as NativeText, View } from "react-native";

import { Button } from "@/components/Button";
import { ErrorText } from "@/components/ErrorText";
import { Fine } from "@/components/Fine";
import { DayScope } from "@/components/routine/DayScope";
import { RoutineEditor } from "@/components/routine/RoutineEditor";
import { TrialSheet } from "@/components/routine/TrialSheet";
import { Screen } from "@/components/Screen";
import { Sheet } from "@/components/Sheet";
import { Text } from "@/components/Text";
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
 * V2F-04, a trial apart from the routine, in a sheet over it. It is only saved to be
 * evaluated, and then adopted or abandoned: leaving drops it (V2F-04b asks first).
 */
export default function Trial() {
  const versions = useRoutineVersions();
  const { trial, setTrial } = useDraftState();
  const [choice, setChoice] = useState<Scope>("all");
  const [quitting, setQuitting] = useState(false);
  // Set once saved: the screen is leaving, the draft must not start again behind it.
  const [left, setLeft] = useState(false);
  const saveTrial = useSaveTrial();
  const { launch, starting } = useLaunchAnalysis(router.replace);

  const current = currentOf(versions.data ?? []);
  const from = toWeek(current?.days);

  // The draft starts from the routine.
  useEffect(() => {
    if (left || !versions.data || trial) return;
    setTrial(toWeek(current?.days));
  }, [left, versions.data, current, trial, setTrial]);
  // Leaving drops the unsaved draft, by the cross as by a swipe down or the back button.
  useEffect(() => () => setTrial(null), [setTrial]);

  const undo = useUndo(trial ?? from, setTrial);

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.dismissTo("/routine");
  };

  if (left || !trial) {
    return (
      <View className="flex-1 items-center justify-center bg-bg">
        <ActivityIndicator accessibilityLabel="Chargement de l’essai" />
      </View>
    );
  }

  const week: Week = trial;
  const day = choice === "all" ? null : DAYS.find((d) => d.day === choice)!;
  const unchanged = sameWeek(week, from);

  const evaluate = () =>
    saveTrial.mutate(week, {
      onSuccess: ({ version }) => {
        if (version === null) return;
        setLeft(true);
        setTrial(null);
        launch("review", version);
      },
    });

  return (
    <TrialSheet
      title="Nouvel essai"
      subtitle={`À partir de la V${current?.version ?? 1}, ta routine actuelle`}
      note="Change des produits ou leur ordre. Ta routine ne bouge pas tant que tu n’adoptes pas cet essai."
      onClose={() => (unchanged ? close() : setQuitting(true))}
      confirmClose={!unchanged}
      closeLabel="Quitter l’essai"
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
              onPress={evaluate}
              disabled={unchanged || !hasActiveProduct({ version: 0, days: week })}
              loading={saveTrial.isPending || starting}
            />
          </>
        }
      >
        <DayScope value={choice} onChange={setChoice} week={week} />
        <RoutineEditor week={week} edit={undo.edit} day={day} saved={from} from={from} trial />
        <Fine icon="info">
          {`Les différences avec la V${current?.version ?? 1} sont signalées.${day ? "" : " Glisse la poignée pour changer l’ordre."}`}
        </Fine>
      </Screen>
      {quitting ? <QuitSheet onStay={() => setQuitting(false)} onQuit={close} /> : null}
    </TrialSheet>
  );
}

/** V2F-04b: leaving a trial with changes loses them, so it asks first. */
function QuitSheet({ onStay, onQuit }: { onStay: () => void; onQuit: () => void }) {
  return (
    <Modal transparent animationType="fade" onRequestClose={onStay}>
      <Sheet title="Quitter l’essai ?" onClose={onStay}>
        <Text tone="ink2">Tes changements dans cet essai ne seront pas gardés. Ta routine actuelle ne change pas.</Text>
        <View className="gap-1.5">
          <Button label="Continuer l’essai" onPress={onStay} />
          {/* Button has no destructive quiet variant: the same .btn.quiet, in the low colour. */}
          <Pressable
            accessibilityRole="button"
            onPress={onQuit}
            className="min-h-11 w-full items-center justify-center px-5 active:opacity-70"
          >
            <NativeText className="font-sans-medium text-[16px] text-low">Quitter sans garder</NativeText>
          </Pressable>
        </View>
      </Sheet>
    </Modal>
  );
}
