import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import type { AnalysisJob } from "@/api/types";
import { BackLink } from "@/components/BackLink";
import { Button } from "@/components/Button";
import { Halo } from "@/components/Halo";
import { Header } from "@/components/Header";
import { Note } from "@/components/Note";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";

/** Ma peau with the "Ce que tu observes" sheet open: the way out of a refusal. */
export const editObserved = () => router.replace({ pathname: "/", params: { observe: "1" } });

/**
 * V2-Refus-medical: the symptoms are for a doctor, so the analysis gives no score. The
 * job's error is the model's sentence on what the person described ("Tu décris…").
 */
export function AnalysisMedical({ job }: { job: AnalysisJob }) {
  const { t } = useTranslation();
  return (
    <Screen
      header={
        <Header back>
          <BackLink label={t("analysis.mySkin")} onPress={() => router.replace("/")} />
        </Header>
      }
      contentClassName="gap-5 pt-10"
      footer={
        <>
          <Button label={t("analysis.editSymptoms")} onPress={editObserved} />
          <Button label={t("analysis.backHome")} variant="quiet" onPress={() => router.replace("/")} />
        </>
      }
    >
      <Halo icon="doctor" />
      <Text variant="display">{t("analysis.medical.title")}</Text>
      <View className="gap-5">
        <Text>
          {job.error ? `${job.error} ` : ""}
          {t("analysis.medical.explanation")}
        </Text>
        <Text>{t("analysis.medical.doctor")}</Text>
      </View>
      {/* 3 refunds a day at most: past them, saying so would be untrue. */}
      {job.refunded_at ? <Note icon="check">{t("analysis.medical.notCounted")}</Note> : null}
    </Screen>
  );
}
