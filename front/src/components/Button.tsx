import { ActivityIndicator, Pressable, Text } from "react-native";

import { Icon, type IconName } from "./Icon";

type Variant = "primary" | "soft" | "quiet";

// [container, fill, font, colour]
const STYLES: Record<Variant, [string, string, string, string]> = {
  primary: ["min-h-[54px]", "bg-ink", "font-sans-semibold text-[17px]", "text-on-ink"],
  soft: ["min-h-[54px]", "bg-sunken", "font-sans-semibold text-[17px]", "text-ink"],
  quiet: ["min-h-11", "", "font-sans-medium text-[16px]", "text-ink"],
};

type ButtonProps = {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  icon?: IconName;
  disabled?: boolean;
  /** Shows a spinner and blocks presses, e.g. while a write is in flight. */
  loading?: boolean;
};

/** The mockup's .btn: full width, primary (ink), soft (sunken) or quiet (text only). */
export function Button({ label, onPress, variant = "primary", icon, disabled, loading }: ButtonProps) {
  const [box, fill, font, enabledColor] = STYLES[variant];
  // The mockup's .btn.disabled: a flat sunken fill with ink3 text (quiet stays text only).
  const bg = disabled && fill ? "bg-sunken" : fill;
  const color = disabled ? "text-ink3" : enabledColor;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      disabled={disabled || loading}
      onPress={onPress}
      className={`w-full flex-row items-center justify-center gap-2 rounded-2xl px-5 active:opacity-80 ${box} ${bg}`}
    >
      {loading ? <ActivityIndicator className={color} /> : icon ? <Icon name={icon} size={20} className={color} /> : null}
      <Text className={`leading-[22px] ${font} ${color}`}>{label}</Text>
    </Pressable>
  );
}
