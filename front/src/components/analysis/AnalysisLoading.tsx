import { ActivityIndicator } from "react-native";

/** The spinner while an analysis (or its job) loads. */
export function AnalysisLoading() {
  return <ActivityIndicator accessibilityLabel="Chargement de l’analyse" />;
}
