import { Pressable, Text } from "react-native";

import { Icon, type IconName } from "./Icon";

type ChipProps = {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
  /** "radio" inside a radiogroup (announced as checked), a toggle button otherwise. */
  role?: "button" | "radio";
};

/** The mockup's .chip: a choice (Matin/Soir, Chaque jour…) or a suggestion. */
export function Chip({ label, selected, onPress, icon, role = "button" }: ChipProps) {
  const color = selected ? "text-on-ink" : "text-ink";
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={
        selected === undefined ? undefined : role === "radio" ? { checked: selected } : { selected }
      }
      onPress={onPress}
      className={`min-h-11 flex-row items-center gap-1.5 rounded-[22px] px-4 active:opacity-70 ${
        selected ? "bg-ink" : "bg-sunken"
      }`}
    >
      {icon ? <Icon name={icon} size={18} className={color} /> : null}
      <Text className={`shrink font-sans-semibold leading-5 text-[15px] ${color}`}>{label}</Text>
    </Pressable>
  );
}
