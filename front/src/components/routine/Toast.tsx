import { useEffect } from "react";
import { Pressable, Text, View } from "react-native";

type ToastProps = {
  message: string;
  /** e.g. "Annuler": the underlined action on the right. */
  action?: string;
  onAction?: () => void;
  /** Called after a few seconds, so the toast goes away on its own. */
  onDismiss: () => void;
};

const DURATION_MS = 5000;

/** The mockup's .toast: what just changed, with a way back. */
export function Toast({ message, action, onAction, onDismiss }: ToastProps) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, DURATION_MS);
    return () => clearTimeout(timer);
  }, [message, onDismiss]);

  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      className="min-h-[52px] flex-row items-center justify-between gap-2 rounded-[14px] bg-ink pl-4 pr-1"
    >
      <Text className="shrink font-sans text-[15px] leading-5 text-on-ink">{message}</Text>
      {action && onAction ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action}
          onPress={onAction}
          className="min-h-11 justify-center px-3 active:opacity-60"
        >
          <Text className="font-sans-bold text-[15px] text-on-ink underline">{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
