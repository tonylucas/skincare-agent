import { router } from "expo-router";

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
  return (
    <Screen
      header={
        <Header back>
          <BackLink label="Ma peau" onPress={() => router.replace("/")} />
        </Header>
      }
      contentClassName="gap-5 pt-10"
      footer={
        <>
          <Button label="Modifier mes symptômes" onPress={editObserved} />
          <Button
            label="Retour à l’accueil"
            variant="quiet"
            onPress={() => router.replace("/")}
          />
        </>
      }
    >
      <Halo icon="help" />
      <Text variant="display">Je ne peux analyser que ta peau.</Text>
      <Text>
        {job.error ? `${job.error} ` : ""}Décris ce que tu observes sur ta peau
        (rougeurs, boutons, tiraillements…) pour que je le relie à ta routine.
        Cette analyse a été décomptée.
      </Text>
    </Screen>
  );
}
