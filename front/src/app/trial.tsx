import { router, useNavigation } from "expo-router";
import { usePreventRemove } from "expo-router/react-navigation";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Modal, Pressable, Text as NativeText, View } from "react-native";

import { BackLink } from "@/components/BackLink";
import { Button } from "@/components/Button";
import { ErrorText } from "@/components/ErrorText";
import { Fine } from "@/components/Fine";
import { Header } from "@/components/Header";
import { Note } from "@/components/Note";
import { DayScope } from "@/components/routine/DayScope";
import { RoutineEditor } from "@/components/routine/RoutineEditor";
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
 * V2F-04, a trial apart from the routine. It is only saved to be compared, and then
 * adopted or abandoned: leaving drops it (V2F-04b asks first).
 */
export default function Trial() {
  const versions = useRoutineVersions();
  const { trial, setTrial } = useDraftState();
  const [choice, setChoice] = useState<Scope>("all");
  // The leaving that waits for V2F-04b's answer: the BackLink, a back gesture or button.
  const [quitting, setQuitting] = useState<(() => void) | null>(null);
  // Set once saved: the screen is leaving, the draft must not start again behind it.
  const [left, setLeft] = useState(false);
  // The routine version the trial started from, sent with it: `current` may move on.
  const basedOn = useRef<number | null>(null);
  const saveTrial = useSaveTrial();
  const { launch, starting } = useLaunchAnalysis(router.replace);

  const current = currentOf(versions.data ?? []);
  const from = toWeek(current?.days);

  // The draft starts from the routine.
  useEffect(() => {
    if (left || !versions.data || trial) return;
    setTrial(toWeek(current?.days));
    basedOn.current = current?.version ?? null;
  }, [left, versions.data, current, trial, setTrial]);
  // Leaving drops the unsaved draft, by the BackLink as by a back gesture or button.
  useEffect(() => () => setTrial(null), [setTrial]);

  const undo = useUndo(trial ?? from, setTrial);
  const unchanged = !trial || sameWeek(trial, from);
  const navigation = useNavigation();
  usePreventRemove(!left && !unchanged, ({ data }) => setQuitting(() => () => navigation.dispatch(data.action)));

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

  const evaluate = () =>
    saveTrial.mutate({ days: week, basedOn: basedOn.current }, {
      onSuccess: ({ version }) => {
        if (version === null) return;
        setLeft(true);
        setTrial(null);
        launch("review", version);
      },
    });

  return (
    <Screen
      header={
        <Header back right={<Text variant="cap" className="pr-2">Essai</Text>}>
          <BackLink label="Routine" onPress={close} />
        </Header>
      }
      contentClassName="gap-3 pt-1 pb-3"
      footer={
        <>
          {undo.toast}
          <ErrorText error={saveTrial.error} />
          {unchanged ? (
            <Fine icon="info" className="pb-1">
              Change au moins un produit ou son ordre pour le comparer à ta routine.
            </Fine>
          ) : null}
          <Button
            label="Comparer"
            onPress={evaluate}
            disabled={unchanged || !hasActiveProduct({ version: 0, days: week })}
            loading={saveTrial.isPending || starting}
          />
        </>
      }
    >
      <Note icon="flask">Essai — ta routine actuelle ne change pas</Note>
      <DayScope value={choice} onChange={setChoice} week={week} />
      <RoutineEditor week={week} edit={undo.edit} day={day} saved={from} from={from} trial />
      {day ? null : (
        <Fine icon="info">Touche un produit pour le retirer de l’essai, glisse la poignée pour changer l’ordre.</Fine>
      )}
      {quitting ? <QuitSheet onStay={() => setQuitting(null)} onQuit={quitting} /> : null}
    </Screen>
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
