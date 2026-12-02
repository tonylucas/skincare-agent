import { router, usePathname } from "expo-router";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button } from "@/components/Button";
import { Text } from "@/components/Text";
import { useAnalyticsConsent } from "@/hooks/useAnalyticsConsent";

/** Asks once whether visits may be measured; the choice changes later in « Compte ». */
export function ConsentBanner() {
  const { t } = useTranslation();
  const { status, choose } = useAnalyticsConsent();
  // The privacy policy it links to stays readable to the end.
  const reading = usePathname() === "/privacy";
  if (status !== "pending" || reading) return null;
  return (
    <View
      accessibilityRole="alert"
      className="absolute inset-x-0 bottom-0 gap-3 rounded-t-3xl border-t border-line bg-bg px-5 pb-6 pt-5"
    >
      <Text variant="body">{t("analytics.banner.body")}</Text>
      <Button variant="quiet" label={t("analytics.banner.more")} onPress={() => router.push("/privacy")} />
      <View className="flex-row gap-3">
        <View className="flex-1">
          <Button variant="soft" label={t("analytics.banner.refuse")} onPress={() => choose(false)} />
        </View>
        <View className="flex-1">
          <Button label={t("analytics.banner.accept")} onPress={() => choose(true)} />
        </View>
      </View>
    </View>
  );
}
