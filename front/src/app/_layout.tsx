import "../global.css";

// Per-weight imports: the package index would bundle all seven weights.
import { BricolageGrotesque_400Regular } from "@expo-google-fonts/bricolage-grotesque/400Regular";
import { BricolageGrotesque_500Medium } from "@expo-google-fonts/bricolage-grotesque/500Medium";
import { BricolageGrotesque_600SemiBold } from "@expo-google-fonts/bricolage-grotesque/600SemiBold";
import { BricolageGrotesque_700Bold } from "@expo-google-fonts/bricolage-grotesque/700Bold";
import { QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { useThemePreference } from "@/hooks/useThemePreference";
import { queryClient } from "@/lib/queryClient";
import { CaptchaProvider } from "@/lib/captcha";
import { RoutineDraftProvider } from "@/lib/routineDraft";
import { SessionProvider, useSession } from "@/lib/session";
import { ThemeProvider } from "@/lib/theme";

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    BricolageGrotesque_400Regular,
    BricolageGrotesque_500Medium,
    BricolageGrotesque_600SemiBold,
    BricolageGrotesque_700Bold,
    BricolageGrotesque_650Condensed: require("../../assets/fonts/BricolageGrotesque_650Condensed.ttf"),
  });

  useEffect(() => {
    if (loaded || error) SplashScreen.hideAsync();
  }, [loaded, error]);

  // A failed font load falls back to the system font rather than a blank app.
  if (!loaded && !error) return null;

  return (
    // The routine's drag and drop (react-native-sortables) needs the gesture root.
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <CaptchaProvider>
              <SessionProvider>
                <RootStack />
              </SessionProvider>
            </CaptchaProvider>
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function RootStack() {
  const { session, loading } = useSession();
  const { scheme } = useThemePreference();
  if (loading) return null;

  // Keyed by account: an unsaved routine never carries over to another session.
  return (
    <RoutineDraftProvider key={session?.user.id ?? "signed-out"}>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={!!session}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="add-product" options={{ presentation: "transparentModal", animation: "fade" }} />
          <Stack.Screen name="join" options={{ presentation: "fullScreenModal" }} />
          <Stack.Screen name="link-account" />
          {/* A trial's evaluation opens as a sheet over Routine, like the trial itself. */}
          <Stack.Screen
            name="analysis"
            options={({ route }) => ({
              presentation: (route.params as { trial?: string } | undefined)?.trial ? "modal" : "fullScreenModal",
            })}
          />
          {/* A sheet over Routine (pageSheet on iOS, closed by a swipe down); full screen elsewhere. */}
          <Stack.Screen name="trial" options={{ presentation: "modal" }} />
          <Stack.Screen name="account" />
          <Stack.Screen name="products" />
          <Stack.Screen name="product" />
        </Stack.Protected>
        {/* Reachable from an anonymous session too: signing in to an existing account. */}
        <Stack.Protected guard={!session || !!session.user.is_anonymous}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
      </Stack>
    </RoutineDraftProvider>
  );
}
