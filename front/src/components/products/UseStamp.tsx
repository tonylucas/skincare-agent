import { Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import i18n from "@/i18n";
import type { Use } from "@/lib/products";

/** Spoken form of a stamp: "Matin, étape 1". */
export function spokenUse(use: Use): string {
  const moment = i18n.t(`common.moments.${use.moment}`);
  return use.step ? i18n.t("products.use.step", { moment, step: use.step }) : i18n.t("products.use.disabled", { moment });
}

/** The V4 mockup's .st: where a product sits. "☀ 1" is morning step 1 of the routine. */
export function UseStamp({ use }: { use: Use }) {
  const box = use.moment === "morning" ? "bg-dawn" : "bg-night";
  const ink = use.moment === "morning" ? "text-dawn-ink" : "text-night-ink";
  return (
    <View className={`h-6 flex-row items-center gap-1 rounded-xl pl-[5px] pr-2 ${box}`}>
      <Icon name={use.moment === "morning" ? "sun" : "moon"} size={13} className={ink} />
      <Text className={`font-sans-bold text-[12px] leading-4 tabular-nums ${ink}`}>{String(use.step ?? "–")}</Text>
    </View>
  );
}
