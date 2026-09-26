import { Pressable, Text } from "react-native";

import { Icon } from "./Icon";

type BackLinkProps = {
  label: string;
  onPress: () => void;
  /** "down" for screens that slide away (the running analysis: "Réduire"). */
  direction?: "back" | "down";
};

/** The mockup's .back: chevron and the name of the screen it returns to. */
export function BackLink({ label, onPress, direction = "back" }: BackLinkProps) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={onPress}
      className="min-h-11 flex-row items-center gap-0.5 pr-3 active:opacity-60"
    >
      <Icon name={direction} />
      <Text className="font-sans-medium text-[17px] text-ink">{label}</Text>
    </Pressable>
  );
}
