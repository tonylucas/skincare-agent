import AsyncStorage from "@react-native-async-storage/async-storage";
import { colorScheme, useColorScheme } from "nativewind";
import { createContext, useCallback, useEffect, useState, type ReactNode } from "react";
import { Appearance, Platform } from "react-native";

export type ThemePreference = "system" | "light" | "dark";

type ThemeState = {
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
  /** The scheme actually shown, once "system" is resolved. */
  scheme: "light" | "dark";
};

const STORAGE_KEY = "theme-preference";
const PREFERENCES: readonly string[] = ["system", "light", "dark"];

export const ThemeContext = createContext<ThemeState | null>(null);

function apply(preference: ThemePreference) {
  // With darkMode "class", NativeWind web drops the dark class on "system": resolve it here.
  if (Platform.OS === "web" && preference === "system") {
    colorScheme.set(Appearance.getColorScheme() === "dark" ? "dark" : "light");
  } else {
    colorScheme.set(preference);
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setState] = useState<ThemePreference | null>(null);
  const { colorScheme: scheme } = useColorScheme();

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .catch(() => null)
      .then((saved) => {
        const value = saved && PREFERENCES.includes(saved) ? (saved as ThemePreference) : "system";
        // Before the first render of the children, so the saved scheme paints first.
        apply(value);
        setState(value);
      });
  }, []);

  useEffect(() => {
    if (!preference) return;
    apply(preference);
    if (Platform.OS !== "web" || preference !== "system") return;
    const subscription = Appearance.addChangeListener(() => apply("system"));
    return () => subscription.remove();
  }, [preference]);

  const setPreference = useCallback((next: ThemePreference) => {
    setState(next);
    AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {});
  }, []);

  // Wait for the saved choice: rendering first would flash the other scheme.
  if (!preference) return null;
  return (
    <ThemeContext.Provider value={{ preference, setPreference, scheme: scheme ?? "light" }}>
      {children}
    </ThemeContext.Provider>
  );
}
