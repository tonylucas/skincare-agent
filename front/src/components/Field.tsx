import { useState, type ReactNode } from "react";
import { Platform, TextInput, View, type TextInputProps } from "react-native";
import { cssInterop } from "nativewind";

import { Icon, type IconName } from "./Icon";

// Lets `placeholderClassName="text-ink2"` colour the placeholder from a token.
cssInterop(TextInput, {
  className: { target: "style", nativeStyleToProp: { textAlign: true } },
  placeholderClassName: { target: false, nativeStyleToProp: { color: "placeholderTextColor" } },
});

type FieldProps = TextInputProps & {
  /** Spoken label; the placeholder is not one. */
  accessibilityLabel: string;
  icon?: IconName;
  /** Right side, e.g. a clear IconButton or an icon. */
  trailing?: ReactNode;
};

/** The mockup's .field: a 54 px text input on surface, outlined in accent while focused. */
export function Field({ icon, trailing, onFocus, onBlur, ...input }: FieldProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View
      className={`min-h-[54px] w-full flex-row items-center gap-2.5 rounded-2xl bg-surface ${
        // The 2 px focus ring eats 1 px of padding so the text does not move.
        focused ? "border-2 border-accent pl-[15px] pr-[5px]" : "border border-line pl-4 pr-1.5"
      }`}
    >
      {icon ? <Icon name={icon} size={20} className="text-ink2" /> : null}
      <TextInput
        className="min-w-0 flex-1 py-3 font-sans text-[16px] text-ink"
        placeholderClassName="text-ink2"
        // Web ignores placeholderClassName, and react-native-web's own ::placeholder rule
        // (var(--placeholderTextColor), unset) beats global.css: the placeholder took the
        // text's colour and read as typed text. The token, as a CSS variable, follows the theme.
        placeholderTextColor={Platform.OS === "web" ? "var(--ink3)" : undefined}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        {...input}
      />
      {trailing}
    </View>
  );
}
