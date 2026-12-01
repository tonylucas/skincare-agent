import { router } from "expo-router";
import { useTranslation } from "react-i18next";

import { serverText } from "@/api/errors";
import type { AnalysisJob } from "@/api/types";
import { BackLink } from "@/components/BackLink";
import { Button } from "@/components/Button";
import { Halo } from "@/components/Halo";
import { Header } from "@/components/Header";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";

import { editObserved } from "./AnalysisMedical";

/**
 * The description was not about the skin or the routine, so the analysis gives no score.
 * The job's error is the server's fixed sentence; the credit stays spent (jobs.run).
 */
export function AnalysisOffTopic({ job }: { job: AnalysisJob }) {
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
          <Button
            label={t("analysis.backHome")}
            variant="quiet"
            onPress={() => router.replace("/")}
          />
        </>
      }
    >
      <Halo icon="help" />
      <Text variant="display">{t("analysis.offTopic.title")}</Text>
      <Text>
        {job.error ? `${serverText(job.error)} ` : ""}
        {t("analysis.offTopic.body")}
      </Text>
    </Screen>
  );
}
