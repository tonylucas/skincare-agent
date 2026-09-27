import { Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import type { Use } from "@/lib/products";

const MOMENT = { morning: "matin", evening: "soir" } as const;

/** Spoken form of a stamp: "Matin, étape 1" or "Essai V8, soir, étape 3". */
export function spokenUse(use: Use): string {
  const step = use.step ? `, étape ${use.step}` : ", désactivé";
  const moment = use.trial ? MOMENT[use.moment] : MOMENT[use.moment].replace(/^./, (c) => c.toUpperCase());
  return use.trial ? `Essai V${use.version}, ${moment}${step}` : `${moment}${step}`;
}

/**
 * The V4 mockup's .st: where a product sits. "☀ 1" is morning step 1 of the routine,
 * "V8" a trial (with its moment and step when `detailed`).
 */
export function UseStamp({ use, detailed }: { use: Use; detailed?: boolean }) {
  const box = use.trial ? "bg-accent-soft" : use.moment === "morning" ? "bg-dawn" : "bg-night";
  const ink = use.trial ? "text-accent" : use.moment === "morning" ? "text-dawn-ink" : "text-night-ink";
  const text = use.trial
    ? `V${use.version}${detailed ? `, ${MOMENT[use.moment]} ${use.step ?? "–"}` : ""}`
    : String(use.step ?? "–");
  return (
    <View className={`h-6 flex-row items-center gap-1 rounded-xl pl-[5px] pr-2 ${box}`}>
      <Icon name={use.trial ? "flask" : use.moment === "morning" ? "sun" : "moon"} size={13} className={ink} />
      <Text className={`font-sans-bold text-[12px] leading-4 tabular-nums ${ink}`}>{text}</Text>
    </View>
  );
}
