import { router } from "expo-router";
import { View } from "react-native";

import { BackLink } from "@/components/BackLink";
import { AnalysisLoading } from "@/components/analysis/AnalysisLoading";
import { AnalysisResult } from "@/components/analysis/AnalysisResult";
import { Header } from "@/components/Header";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { useStore } from "@/hooks/useStore";
import { sameInstant } from "@/lib/format";

const leave = () => (router.canGoBack() ? router.back() : router.replace("/"));

/** A stored analysis, found by its created_at. */
export function AnalysisStored({ at }: { at: string }) {
  const { data: store, isPending } = useStore();
  const analysis = store?.analyses?.find((a) => !!a.created_at && sameInstant(a.created_at, at));
  if (analysis) return <AnalysisResult analysis={analysis} />;
  return (
    <Screen
      header={
        <Header back>
          <BackLink label="Ma peau" onPress={leave} />
        </Header>
      }
      contentClassName="gap-4 pt-7"
    >
      {isPending ? (
        <View className="items-center pt-10">
          <AnalysisLoading />
        </View>
      ) : (
        <>
          <Text variant="display">Analyse introuvable.</Text>
          <Text tone="ink2">
            Elle ne figure pas dans tes données. Reviens à Ma peau pour
            retrouver tes analyses.
          </Text>
        </>
      )}
    </Screen>
  );
}
