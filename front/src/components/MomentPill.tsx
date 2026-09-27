import { Text, View } from "react-native";

import { Icon } from "./Icon";

type MomentPillProps = {
  moment: "am" | "pm";
  /** Ready-made text, e.g. Adjustment.when ("Mardi soir", "Tous les matins"). */
  label: string;
};

/** The mockup's .mo: dawn pill for the morning, night pill for the evening. */
export function MomentPill({ moment, label }: MomentPillProps) {
  const am = moment === "am";
  const fg = am ? "text-dawn-ink" : "text-night-ink";
  return (
    <View className={`min-h-7 flex-row items-center gap-1.5 rounded-[14px] pl-2 pr-2.5 ${am ? "bg-dawn" : "bg-night"}`}>
      <Icon name={am ? "sun" : "moon"} size={14} className={fg} />
      <Text className={`font-sans-semibold text-[13px] leading-[18px] ${fg}`}>{label}</Text>
    </View>
  );
}
