import { useState } from "react";
import { Pressable, type TextInputProps } from "react-native";

import { Field } from "@/components/Field";
import { Icon } from "@/components/Icon";

type PasswordFieldProps = TextInputProps & { accessibilityLabel: string };

/** A Field whose trailing eye shows or hides the password. */
export function PasswordField(props: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const label = visible ? "Masquer le mot de passe" : "Afficher le mot de passe";
  return (
    <Field
      secureTextEntry={!visible}
      autoCapitalize="none"
      autoCorrect={false}
      {...props}
      trailing={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          onPress={() => setVisible((v) => !v)}
          className="h-11 w-11 shrink-0 items-center justify-center rounded-full active:opacity-60"
        >
          <Icon name={visible ? "eyeOff" : "eye"} size={22} className="text-ink2" />
        </Pressable>
      }
    />
  );
}
