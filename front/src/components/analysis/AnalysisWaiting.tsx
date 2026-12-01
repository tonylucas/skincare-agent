import { useTranslation } from "react-i18next";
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
import i18n from "@/i18n";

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
    { label: i18n.t("analysis.steps.research"), caption: stage === 0 ? sheets : undefined },
    // A review is a trial's comparison with the routine (TAC-169).
    { label: review ? i18n.t("analysis.steps.compareRoutine") : i18n.t("analysis.steps.compareSymptoms") },
    { label: review ? i18n.t("analysis.steps.remainingChanges") : i18n.t("analysis.steps.changes") },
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
  const { t } = useTranslation();
  const research = stage === 0 && productsTotal ? productsDone / productsTotal : 0;
  const sheets = productsTotal ? t("analysis.steps.sheets", { count: productsDone, total: productsTotal }) : undefined;
  return (
    <Screen
      header={<Header>{trial ? null : <BackLink label={t("analysis.collapse")} direction="down" onPress={onLeave} />}</Header>}
      contentClassName="gap-7 pt-7"
      footer={
        demo ? undefined : trial ? (
          <Fine className="justify-center" textClassName="text-center">
            {t("analysis.waiting.trialFootnote")}
          </Fine>
        ) : (
          <>
            {/* The mockup promises a notification; there is none yet, the store keeps the result. */}
            <Fine className="justify-center" textClassName="text-center">
              {t("analysis.waiting.footnote")}
            </Fine>
            <Button
              variant="soft"
              label={t("analysis.waiting.background")}
              onPress={onLeave}
            />
          </>
        )
      }
    >
      <View className="gap-3">
        <Text variant="cap">{meta}</Text>
        <Text variant="display">{t("analysis.waiting.title")}</Text>
      </View>
      <ScoreStrip value={((stage + research) * 10) / 3} variant="run" />
      <Steps steps={stages(kind, stage, sheets)} />
    </Screen>
  );
}
