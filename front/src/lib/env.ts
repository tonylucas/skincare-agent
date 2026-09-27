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
};
