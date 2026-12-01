import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconButton } from "./IconButton";
import { Text } from "./Text";

type SheetProps = {
  title: string;
  onClose: () => void;
  children: ReactNode;
};

/**
 * The mockup's .scrim + .sheet. It fills its parent: render it from a route presented as
 * "transparentModal", or inside a <Modal transparent>. Swiping its head down closes it.
 */
export function Sheet({ title, onClose, children }: SheetProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  // No drag-along animation: a swipe down past either threshold just closes it.
  const swipe = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetY(8)
    .onEnd((e) => {
      if (e.translationY > 60 || e.velocityY > 800) onClose();
    });
  return (
    // Gestures inside a <Modal> need their own root on Android.
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardAvoidingView className="flex-1 justify-end" behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.close")}
          onPress={onClose}
          className="absolute inset-0 bg-scrim"
        />
        {/* Never taller than the screen below its top inset: a long sheet scrolls its
            content under a head that stays in view, with « Fermer ». */}
        <View
          accessibilityViewIsModal
          aria-modal
          role="dialog"
          aria-label={title}
          className="shrink gap-[18px] rounded-t-[26px] bg-surface px-5 pt-2"
          style={{ marginTop: insets.top + 8, paddingBottom: 34 + insets.bottom }}
        >
          <GestureDetector gesture={swipe}>
            <View className="gap-[18px]">
              <View className="mx-auto h-[5px] w-[38px] rounded-[3px] bg-line" />
              <View className="flex-row items-center justify-between">
                <Text variant="head">{title}</Text>
                <IconButton icon="close" label={t("common.close")} size={22} onPress={onClose} className="-mr-2.5" />
              </View>
            </View>
          </GestureDetector>
          <ScrollView
            className="shrink grow-0"
            contentContainerClassName="gap-[18px]"
            keyboardShouldPersistTaps="handled"
            // A short sheet stays still on iOS instead of rubber-banding.
            alwaysBounceVertical={false}
          >
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </GestureHandlerRootView>
  );
}
