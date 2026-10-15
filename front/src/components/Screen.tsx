import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type ScreenProps = {
  header?: ReactNode;
  children?: ReactNode;
  /** Pinned under the content (.foot): buttons, notes, the day selector. */
  footer?: ReactNode;
  /** False for screens that lay themselves out (chat). */
  scroll?: boolean;
  /** Tab screens set false: the tab bar already covers the bottom inset. */
  bottomInset?: boolean;
  /** False when the header covers the top inset itself (a trial's tinted head). */
  topInset?: boolean;
  /** Extra classes on the body (.main), e.g. its gap and top padding. */
  contentClassName?: string;
  footerClassName?: string;
};

/** A full screen of the mockup: safe area, header, scrolling body, pinned footer. */
export function Screen({
  header,
  children,
  footer,
  scroll = true,
  bottomInset = true,
  topInset = true,
  contentClassName = "",
  footerClassName = "",
}: ScreenProps) {
  const insets = useSafeAreaInsets();
  const body = `grow px-5 ${contentClassName}`;
  return (
    <KeyboardAvoidingView
      className="flex-1 bg-bg"
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={{ paddingTop: topInset ? insets.top : 0, paddingBottom: bottomInset && !footer ? insets.bottom : 0 }}
    >
      {header}
      {scroll ? (
        <ScrollView className="flex-1" contentContainerClassName={body} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View className={`flex-1 ${body}`}>{children}</View>
      )}
      {footer ? (
        <View
          className={`gap-1.5 px-5 pt-3 ${footerClassName}`}
          style={{ paddingBottom: 12 + (bottomInset ? insets.bottom : 0) }}
        >
          {footer}
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}
