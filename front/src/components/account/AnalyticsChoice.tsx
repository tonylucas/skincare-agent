import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Chip } from "@/components/Chip";
import { useAnalyticsConsent } from "@/hooks/useAnalyticsConsent";

/** Yes or no to visit measurement, as easy to withdraw as to give. */
export function AnalyticsChoice() {
  const { t } = useTranslation();
  const { status, choose } = useAnalyticsConsent();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t("analytics.account.title")} className="flex-row flex-wrap gap-2 px-4 py-3">
      <Chip role="radio" label={t("analytics.account.on")} selected={status === "granted"} onPress={() => choose(true)} />
      <Chip role="radio" label={t("analytics.account.off")} selected={status === "denied"} onPress={() => choose(false)} />
    </View>
  );
}
