import { Text, View } from "react-native";

/** Under a single day's bands: how a disabled product and a day-only product look. */
export function DayLegend() {
  return (
    <View className="shrink-0 flex-row flex-wrap gap-4">
      <View className="flex-row items-center gap-1.5">
        <Text aria-hidden className="font-sans-medium text-[13px] leading-[18px] text-ink3 line-through">
          Abc
        </Text>
        <Text className="font-sans text-[13px] leading-[18px] text-ink2">Désactivé ce jour, sans numéro</Text>
      </View>
      <View className="flex-row items-center gap-1.5">
        <View aria-hidden className="h-3.5 w-[22px] rounded-[7px] border-[1.5px] border-accent" />
        <Text className="font-sans text-[13px] leading-[18px] text-ink2">Seulement ce jour</Text>
      </View>
    </View>
  );
}
