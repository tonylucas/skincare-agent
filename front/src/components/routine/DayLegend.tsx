import { Text, View } from "react-native";

/** Under a single day's bands: how a disabled product and a day-only product look. */
export function DayLegend() {
  return (
    <View className="shrink-0 flex-row flex-wrap gap-4">
      <Swatch label="Désactivé ce jour" className="border-dashed border-ink3" />
      <Swatch label="Seulement ce jour" className="border-solid border-accent bg-accent-soft" />
    </View>
  );
}

function Swatch({ label, className }: { label: string; className: string }) {
  return (
    <View className="flex-row items-center gap-1.5">
      <View aria-hidden className={`h-3.5 w-[22px] rounded-[7px] border-[1.5px] ${className}`} />
      <Text className="font-sans text-[13px] leading-[18px] text-ink2">{label}</Text>
    </View>
  );
}
