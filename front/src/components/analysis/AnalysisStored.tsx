import { router } from "expo-router";
import { View } from "react-native";

import { BackLink } from "@/components/BackLink";
import { AnalysisLoading } from "@/components/analysis/AnalysisLoading";
import { AnalysisResult } from "@/components/analysis/AnalysisResult";
import { Header } from "@/components/Header";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { useAnalysis } from "@/hooks/useAnalyses";

const leave = () => (router.canGoBack() ? router.back() : router.replace("/"));

/** A stored analysis, read by its id. */
export function AnalysisStored({ id }: { id: string }) {
  const { data: analysis, isPending, error } = useAnalysis(id);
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
          <Text variant="display">{error ? "Analyse indisponible." : "Analyse introuvable."}</Text>
          <Text tone="ink2">
            {error?.message ??
              "Elle ne figure pas dans tes données. Reviens à Ma peau pour retrouver tes analyses."}
          </Text>
        </>
      )}
    </Screen>
  );
}
