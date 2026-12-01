import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";

import { Icon } from "@/components/Icon";
import { MomentPill } from "@/components/MomentPill";
import { Text } from "@/components/Text";

/** The mockup's .demo (V5-D): opens the example routine's analysis, nothing to fill in. */
export function DemoCard() {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("home.demo.label")}
      onPress={() => router.push({ pathname: "/analysis", params: { demo: "1" } })}
      className="shrink-0 gap-3 rounded-[18px] border border-line bg-surface px-4 pt-3.5 active:opacity-80"
    >
      <View className="flex-row items-start gap-3">
        <View className="h-10 w-10 items-center justify-center rounded-full bg-accent-soft">
          <Icon name="sparkles" size={20} className="text-accent" />
        </View>
        <View className="flex-1 gap-0.5">
          <Text variant="callout" strong>
            {t("home.demo.title")}
          </Text>
          <Text variant="cap">{t("home.demo.caption")}</Text>
        </View>
      </View>
      <View className="flex-row flex-wrap gap-1.5">
        <MomentPill moment="am" label={t("home.demo.products")} />
        <MomentPill moment="pm" label={t("home.demo.products")} />
      </View>
      <View className="min-h-[46px] flex-row items-center justify-between border-t border-line">
        <Text variant="callout" tone="accent" strong>
          {t("home.seeAnalysis")}
        </Text>
        <Icon name="forward" size={18} className="text-accent" />
      </View>
    </Pressable>
  );
}
