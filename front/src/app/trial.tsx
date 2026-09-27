import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";

import { Button } from "@/components/Button";
import { DaySelector, type DayChoice } from "@/components/DaySelector";
import { ErrorText } from "@/components/ErrorText";
import { Fine } from "@/components/Fine";
import { Header } from "@/components/Header";
import { IconButton } from "@/components/IconButton";
import { RoutineEditor } from "@/components/routine/RoutineEditor";
import { TrialChip, TrialFrame } from "@/components/routine/TrialChip";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { useLaunchAnalysis } from "@/hooks/analysisRun";
import { useRoutineVersions } from "@/hooks/useRoutineVersions";
import { useSaveTrial } from "@/hooks/versionMutations";
import { hasActiveProduct } from "@/hooks/homeSummary";
import { DAYS } from "@/lib/days";
import { changedDays, sameWeek, toWeek, type Week } from "@/lib/routine";
import { useDraftState } from "@/lib/routineDraft";
import { currentOf } from "@/lib/versions";

/**
 * V3-A2, a trial apart from the routine: /trial starts one from the routine,
 * /trial?version=N reopens a saved trial not yet evaluated. Saving never adopts it.
 */
export default function Trial() {
  const { version } = useLocalSearchParams<{ version?: string }>();
  const replaces = version ? Number(version) : null;
  const versions = useRoutineVersions();
  const { trial, setTrial } = useDraftState();
  const [choice, setChoice] = useState<DayChoice>("all");
  // Set once saved: the screen is leaving, the draft must not start again behind it.
  const [left, setLeft] = useState(false);
  const saveTrial = useSaveTrial();
  const { launch, starting } = useLaunchAnalysis(router.replace);

  const current = currentOf(versions.data ?? []);
  const reopened = replaces !== null ? versions.data?.find((v) => v.version === replaces) : undefined;
  const from = toWeek(current?.days);
  // What the trial held before these edits: its removals stay shown until saved.
  const saved = toWeek((reopened ?? current)?.days);

  // The draft starts from the reopened trial, or the routine; an unsaved one of the same
  // trial is kept, like the routine's draft.
  useEffect(() => {
    if (left || !versions.data || trial?.replaces === replaces) return;
    setTrial({ replaces, week: toWeek((reopened ?? current)?.days) });
  }, [left, versions.data, replaces, reopened, current, trial?.replaces, setTrial]);

  const close = () => {
    setTrial(null);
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
  const edit = (next: Week) => setTrial({ replaces, week: next });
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
    <View className="flex-1">
      <Screen
        header={
          <Header back right={<View className="w-11" />}>
            <IconButton icon="close" label="Fermer l’essai sans l’enregistrer" onPress={close} />
            <TrialChip label={replaces ? `Essai V${replaces}` : "Nouvel essai"} />
          </Header>
        }
        contentClassName="gap-3 pt-2 pb-3"
        footer={
          <>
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
            <DaySelector value={choice} onChange={setChoice} changed={changedDays(week)} />
          </>
        }
      >
        <Text variant="callout" tone="ink2">
          {`À partir de ta routine actuelle, la V${current?.version ?? 1}. Change les produits ou leur ordre : ta routine ne bouge pas tant que tu n’as pas adopté cet essai.`}
        </Text>
        <RoutineEditor week={week} edit={edit} day={day} saved={saved} from={from} trial />
        <Fine icon="info">Ce qui diffère de ta routine actuelle est entouré.</Fine>
      </Screen>
      <TrialFrame />
    </View>
  );
}
