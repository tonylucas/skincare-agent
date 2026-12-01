import { useTranslation } from "react-i18next";
import { ActivityIndicator } from "react-native";

/** The spinner while an analysis (or its job) loads. */
export function AnalysisLoading() {
  const { t } = useTranslation();
  return <ActivityIndicator accessibilityLabel={t("analysis.loading")} />;
}
