import { Pressable, Text } from "react-native";

// The V1 mockup's .tag.exc ("Seulement ce jour"): accent outline on accentSoft, in or out
// of a band, so it matches the DayLegend swatch.
const BOX = "border-[1.5px] border-accent bg-accent-soft";

type OnlyTagProps = {
  label: string;
  onPress: () => void;
  accessibilityLabel: string;
  inactive?: boolean;
};

/** A product used on this day only. */
export function OnlyTag({ label, onPress, accessibilityLabel, inactive }: OnlyTagProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      className={`min-h-11 max-w-full flex-row items-center rounded-[22px] px-3.5 active:opacity-70 ${BOX} ${inactive ? "opacity-70" : ""}`}
    >
      <Text
        numberOfLines={1}
        className={`shrink font-sans-medium text-[15px] leading-5 text-ink ${inactive ? "line-through" : ""}`}
      >
        {label}
      </Text>
    </Pressable>
  );
}
