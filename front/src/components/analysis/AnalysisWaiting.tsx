import { View } from "react-native";

import { BackLink } from "@/components/BackLink";
import { Button } from "@/components/Button";
import { Fine } from "@/components/Fine";
import { Header } from "@/components/Header";
import { ScoreStrip } from "@/components/ScoreStrip";
import { Screen } from "@/components/Screen";
import { Steps, type Step } from "@/components/Steps";
import { Text } from "@/components/Text";
import type { AnalysisKind } from "@/hooks/analysisRun";
import { longDate } from "@/lib/format";

type AnalysisWaitingProps = {
  kind: AnalysisKind;
  meta: string;
  /** created_at of the symptoms analysis a review is judged against. */
  baselineDate?: string;
  /** The stage in progress (0 to 2); earlier ones show as done. */
  stage?: number;
  /** The example routine's run: nothing is stored, so no footer (leave in background, kept in Ma peau). */
  demo?: boolean;
  /** A trial's run: waited for on screen, its result is only shown at the end. */
  trial?: boolean;
  onLeave: () => void;
};

// ponytail: the job reports only running/done/failed, so a real run stays on the first
// stage (product research, where every run starts); only the demo moves `stage`. Live progress (AG-UI) will
// tick the stages, fill the strip and give the "N fiches sur M" caption.
function stages(
  kind: AnalysisKind,
  stage: number,
  baselineDate?: string,
): Step[] {
  const review = kind === "review";
  const steps: Omit<Step, "state">[] = [
    { label: "Recherche des produits" },
    {
      label:
        review && baselineDate
          ? `Comparaison avec tes symptômes du ${longDate(baselineDate)}`
          : "Comparaison avec tes symptômes",
    },
    { label: review ? "Ce qu’il reste à changer" : "Ce qu’il faut changer" },
  ];
  return steps.map((step, i) => ({
    ...step,
    state: i < stage ? "done" : i === stage ? "current" : "todo",
  }));
}

/** V2-Analyse-en-cours: the 20-60 s wait of a running analysis job. */
export function AnalysisWaiting({
  kind,
  meta,
  baselineDate,
  stage = 0,
  demo = false,
  trial = false,
  onLeave,
}: AnalysisWaitingProps) {
  return (
    <Screen
      header={<Header>{trial ? null : <BackLink label="Réduire" direction="down" onPress={onLeave} />}</Header>}
      contentClassName="gap-7 pt-7"
      footer={
        demo ? undefined : trial ? (
          <Fine className="justify-center" textClassName="text-center">
            Environ une minute. Reste sur cet écran : tu choisiras ensuite d’adopter cet essai ou de l’abandonner.
          </Fine>
        ) : (
          <>
            {/* The mockup promises a notification; there is none yet, the store keeps the result. */}
            <Fine className="justify-center" textClassName="text-center">
              Environ une minute. Tu peux quitter l’écran : le résultat sera
              enregistré dans Ma peau.
            </Fine>
            <Button
              variant="soft"
              label="Continuer en arrière-plan"
              onPress={onLeave}
            />
          </>
        )
      }
    >
      <View className="gap-3">
        <Text variant="cap">{meta}</Text>
        <Text variant="display">On lit tes produits un par un.</Text>
      </View>
      <ScoreStrip value={(stage * 10) / 3} variant="run" />
      <Steps steps={stages(kind, stage, baselineDate)} />
    </Screen>
  );
}
