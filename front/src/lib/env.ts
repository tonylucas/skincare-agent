function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`Missing ${name}: copy front/.env.example to front/.env.`);
  return value;
}

// Static `process.env.EXPO_PUBLIC_*` references: Expo only inlines those.
export const env = {
  supabaseUrl: required("EXPO_PUBLIC_SUPABASE_URL", process.env.EXPO_PUBLIC_SUPABASE_URL),
  supabaseKey: required(
    "EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  ),
  apiUrl: required("EXPO_PUBLIC_API_URL", process.env.EXPO_PUBLIC_API_URL),
  // The CopilotKit runtime (copilot/) the chat talks to; unset, the local one.
  copilotUrl: process.env.EXPO_PUBLIC_COPILOT_URL || "http://localhost:4000/api/copilotkit",
  // Optional: unset, the app asks Supabase Auth for no captcha (the local stack has none).
  turnstileSiteKey: process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY || undefined,
  // Optional: unset, no analytics and no consent banner (local stack, E2E).
  posthogKey: process.env.EXPO_PUBLIC_POSTHOG_KEY || undefined,
};
