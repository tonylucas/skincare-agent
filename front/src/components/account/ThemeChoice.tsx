import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Chip } from "@/components/Chip";
import { useThemePreference } from "@/hooks/useThemePreference";
import type { ThemePreference } from "@/lib/theme";

const CHOICES: ThemePreference[] = ["system", "light", "dark"];

/** Light/dark toggle: follows the device by default, saved on this device. */
export function ThemeChoice() {
  const { t } = useTranslation();
  const { preference, setPreference } = useThemePreference();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t("account.theme.title")} className="flex-row flex-wrap gap-2 px-4 py-3">
      {CHOICES.map((value) => (
        <Chip key={value} role="radio" label={t(`account.theme.${value}`)} selected={preference === value} onPress={() => setPreference(value)} />
      ))}
    </View>
  );
}
