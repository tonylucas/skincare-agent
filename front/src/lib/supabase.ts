import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";

import type { Database } from "./database.types";
import { env } from "./env";

// Publishable key only: signed-in users can read their rows, every write goes through the API.
export const supabase = createClient<Database>(env.supabaseUrl, env.supabaseKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    // Never a session from the page's address: a link posted anywhere could carry someone
    // else's tokens and sign the visitor in to that account. E-mail links go through
    // /auth/confirm (verifyOtp) instead.
    detectSessionInUrl: false,
  },
});

// Native apps do not get the browser's visibility events: refresh only while in foreground.
if (Platform.OS !== "web") {
  AppState.addEventListener("change", (state) => {
    if (state === "active") supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
