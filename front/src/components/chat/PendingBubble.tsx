import { ActivityIndicator, View } from "react-native";

/** The answer being written: an ai bubble (.bub.ai) holding a spinner. */
export function PendingBubble() {
  return (
    <View
      accessible
      accessibilityLabel="Réponse en cours"
      accessibilityLiveRegion="polite"
      className="min-h-[47px] justify-center self-start rounded-[20px] rounded-bl-md bg-surface px-4 py-3"
    >
      <ActivityIndicator size="small" className="text-ink2" />
    </View>
  );
}
