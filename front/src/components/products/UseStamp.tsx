import { Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import type { Use } from "@/lib/products";

const MOMENT = { morning: "Matin", evening: "Soir" } as const;

/** Spoken form of a stamp: "Matin, étape 1". */
export function spokenUse(use: Use): string {
  return `${MOMENT[use.moment]}${use.step ? `, étape ${use.step}` : ", désactivé"}`;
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
