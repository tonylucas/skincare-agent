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
  onLeave: () => void;
};

// ponytail: the call is blocking and reports nothing until it ends, so the first stage
// (product research, where every run starts) stays current. Live progress (AG-UI) will
// tick the stages, fill the strip and give the "N fiches sur M" caption.
function stages(kind: AnalysisKind, baselineDate?: string): Step[] {
  const review = kind === "review";
  return [
    { label: "Recherche des produits", state: "current" },
    {
      label:
        review && baselineDate
          ? `Comparaison avec tes symptômes du ${longDate(baselineDate)}`
          : "Comparaison avec tes symptômes",
      state: "todo",
    },
    { label: review ? "Ce qu’il reste à changer" : "Ce qu’il faut changer", state: "todo" },
  ];
}

/** V2-Analyse-en-cours: the 20-60 s wait of POST /analyses. */
export function AnalysisWaiting({ kind, meta, baselineDate, onLeave }: AnalysisWaitingProps) {
  return (
    <Screen
      header={
        <Header>
          <BackLink label="Réduire" direction="down" onPress={onLeave} />
        </Header>
      }
      contentClassName="gap-7 pt-7"
      footer={
        <>
          {/* The mockup promises a notification; there is none yet, the store keeps the result. */}
          <Fine className="justify-center" textClassName="text-center">
            Environ une minute. Tu peux quitter l’écran : le résultat sera enregistré dans Ma peau.
          </Fine>
          <Button variant="soft" label="Continuer en arrière-plan" onPress={onLeave} />
        </>
      }
    >
      <View className="gap-3">
        <Text variant="cap">{meta}</Text>
        <Text variant="display">On lit tes produits un par un.</Text>
      </View>
      <ScoreStrip value={0} variant="run" />
      <Steps steps={stages(kind, baselineDate)} />
    </Screen>
  );
}
