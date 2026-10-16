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

type AnalysisWaitingProps = {
  kind: AnalysisKind;
  meta: string;
  /** The stage in progress (0 to 2, the job's `stage`); earlier ones show as done. */
  stage?: number;
  /** Product sheets read and to read during stage 0; no caption while the total is 0. */
  productsDone?: number;
  productsTotal?: number;
  /** The example routine's run: nothing is stored, so no footer (leave in background, kept in Ma peau). */
  demo?: boolean;
  /** A trial's run: waited for on screen, its result is only shown at the end. */
  trial?: boolean;
  onLeave: () => void;
};

// The job's stage comes from the graph (agent.py). A review answers the comparison and
// the changes in one model call: its stage stops at 1, and steps 2 and 3 tick together.
function stages(kind: AnalysisKind, stage: number, sheets?: string): Step[] {
  const review = kind === "review";
  const steps: Omit<Step, "state">[] = [
    { label: "Recherche des produits", caption: stage === 0 ? sheets : undefined },
    // A review is a trial's comparison with the routine (TAC-169).
    { label: review ? "Comparaison avec ta routine actuelle" : "Comparaison avec tes symptômes" },
    { label: review ? "Ce qu’il reste à changer" : "Ce qu’il faut changer" },
  ];
  return steps.map((step, i) => {
    const at = review ? Math.min(i, 1) : i;
    return { ...step, state: at < stage ? "done" : at === stage ? "current" : "todo" };
  });
}

/** V2-Analyse-en-cours: the 20-60 s wait of a running analysis job. */
export function AnalysisWaiting({
  kind,
  meta,
  stage = 0,
  productsDone = 0,
  productsTotal = 0,
  demo = false,
  trial = false,
  onLeave,
}: AnalysisWaitingProps) {
  const research = stage === 0 && productsTotal ? productsDone / productsTotal : 0;
  const sheets = productsTotal
    ? `${productsDone} ${productsDone > 1 ? "fiches" : "fiche"} sur ${productsTotal}`
    : undefined;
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
      <ScoreStrip value={((stage + research) * 10) / 3} variant="run" />
      <Steps steps={stages(kind, stage, sheets)} />
    </Screen>
  );
}
