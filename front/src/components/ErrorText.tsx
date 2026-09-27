import { Text } from "react-native";

/** A failure message (already in French), announced to screen readers as it appears. */
export function ErrorText({ error }: { error?: Error | string | null }) {
  const message = typeof error === "string" ? error : error?.message;
  if (!message) return null;
  return (
    <Text accessibilityRole="alert" accessibilityLiveRegion="polite" className="t-callout text-low">
      {message}
    </Text>
  );
}
