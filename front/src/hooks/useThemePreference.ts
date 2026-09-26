import { useContext } from "react";

import { ThemeContext } from "@/lib/theme";

/** Light/dark preference for the Account toggle: "system" follows the device. */
export function useThemePreference() {
  const state = useContext(ThemeContext);
  if (!state) throw new Error("useThemePreference must be used inside ThemeProvider.");
  return state;
}
