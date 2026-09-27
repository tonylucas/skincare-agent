import { View } from "react-native";

import { Chip } from "@/components/Chip";
import { useThemePreference } from "@/hooks/useThemePreference";
import type { ThemePreference } from "@/lib/theme";

const CHOICES: { value: ThemePreference; label: string }[] = [
  { value: "system", label: "Système" },
  { value: "light", label: "Clair" },
  { value: "dark", label: "Sombre" },
];

/** Light/dark toggle: follows the device by default, saved on this device. */
export function ThemeChoice() {
  const { preference, setPreference } = useThemePreference();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Apparence" className="flex-row flex-wrap gap-2 px-4 py-3">
      {CHOICES.map(({ value, label }) => (
        <Chip key={value} role="radio" label={label} selected={preference === value} onPress={() => setPreference(value)} />
      ))}
    </View>
  );
}
