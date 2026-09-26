import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, Pressable, View } from "react-native";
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
 * "transparentModal", or inside a <Modal transparent>.
 */
export function Sheet({ title, onClose, children }: SheetProps) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView className="flex-1 justify-end" behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Fermer"
        onPress={onClose}
        className="absolute inset-0 bg-scrim"
      />
      <View
        accessibilityViewIsModal
        aria-modal
        role="dialog"
        aria-label={title}
        className="gap-[18px] rounded-t-[26px] bg-surface px-5 pt-2"
        style={{ paddingBottom: 34 + insets.bottom }}
      >
        <View className="mx-auto h-[5px] w-[38px] rounded-[3px] bg-line" />
        <View className="flex-row items-center justify-between">
          <Text variant="head">{title}</Text>
          <IconButton icon="close" label="Fermer" size={22} onPress={onClose} className="-mr-2.5" />
        </View>
        {children}
      </View>
    </KeyboardAvoidingView>
  );
}
