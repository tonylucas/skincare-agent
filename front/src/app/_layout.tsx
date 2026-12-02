import "../global.css";
import "@/i18n";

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
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { MinorScreen } from "@/components/account/MinorScreen";
import { ConsentBanner } from "@/components/analytics/ConsentBanner";
import { useAnalyticsConsent } from "@/hooks/useAnalyticsConsent";
import { useProfile } from "@/hooks/useProfile";
import { useThemePreference } from "@/hooks/useThemePreference";
import { identifyAccount, startAnalytics } from "@/lib/analytics";
import { isMinor } from "@/lib/birthDate";
import { queryClient } from "@/lib/queryClient";
import { CaptchaProvider } from "@/lib/captcha";
import { RoutineDraftProvider } from "@/lib/routineDraft";
import { SessionProvider, useSession } from "@/lib/session";
import { ThemeProvider } from "@/lib/theme";

SplashScreen.preventAutoHideAsync();
startAnalytics();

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
      {/* A phone-width column: on a desktop browser the app is framed, not stretched; on a
          phone it fills the screen as before. */}
      <View className="flex-1 bg-sunken">
        <View className="w-full max-w-[480px] flex-1 self-center overflow-hidden bg-bg md:border-x md:border-line">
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
        </View>
      </View>
    </GestureHandlerRootView>
  );
}

function RootStack() {
  const { session, loading } = useSession();
  const { scheme } = useThemePreference();
  const minor = isMinor(useProfile().data?.birth_date);
  const consent = useAnalyticsConsent().status;
  const userId = session?.user.id;
  useEffect(() => {
    if (userId && consent === "granted") identifyAccount(userId);
  }, [userId, consent]);
  if (loading) return null;

  // Keyed by account: an unsaved routine never carries over to another session.
  return (
    <RoutineDraftProvider key={session?.user.id ?? "signed-out"}>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={!!session}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen
            name="add-product"
            options={{ presentation: "transparentModal", animation: "fade" }}
          />
          <Stack.Screen
            name="join"
            options={{ presentation: "fullScreenModal" }}
          />
          <Stack.Screen name="link-account" />
          <Stack.Screen
            name="analysis"
            options={{ presentation: "fullScreenModal" }}
          />
          <Stack.Screen name="trial" />
          <Stack.Screen name="account" />
          <Stack.Screen name="products" />
          <Stack.Screen name="product" />
        </Stack.Protected>
        {/* Reachable from an anonymous session too: signing in to an existing account. */}
        <Stack.Protected guard={!session || !!session.user.is_anonymous}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
      </Stack>
      {/* Under 18 by the declared birth date: covers the whole app, the navigator stays mounted. */}
      {session && minor ? (
        <View className="absolute inset-0 bg-bg">
          <MinorScreen />
        </View>
      ) : null}
      <ConsentBanner />
    </RoutineDraftProvider>
  );
}
