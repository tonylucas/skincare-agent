import { router } from "expo-router";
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
          <Button label="Retour à l’accueil" variant="quiet" onPress={() => router.replace("/")} />
        </>
      }
    >
      <Halo icon="doctor" />
      <Text variant="display">Ça, c’est à montrer à un médecin.</Text>
      <View className="gap-5">
        <Text>
          {job.error ? `${job.error} ` : ""}Une routine de soin ne l’explique pas, et une note n’aurait pas
          de sens ici.
        </Text>
        <Text>
          Ton médecin traitant ou un dermatologue saura te dire ce qu’il en est. Tu peux relancer une analyse
          pour le reste de ta peau.
        </Text>
      </View>
      {/* 3 refunds a day at most: past them, saying so would be untrue. */}
      {job.refunded_at ? <Note icon="check">Cette analyse ne t’a pas été décomptée.</Note> : null}
    </Screen>
  );
}
