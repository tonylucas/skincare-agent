import { Pressable } from "react-native";

import { Icon, type IconName } from "./Icon";

type IconButtonProps = {
  icon: IconName;
  /** Spoken label, e.g. "Compte" or "Fermer". */
  label: string;
  onPress?: () => void;
  disabled?: boolean;
  size?: number;
  className?: string;
  iconClassName?: string;
};

/** The mockup's .iconbtn: a 44 px round target around a single icon. */
export function IconButton({
  icon,
  label,
  onPress,
  disabled,
  size = 24,
  className = "",
  iconClassName,
}: IconButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      accessibilityState={{ disabled }}
      className={`h-11 w-11 shrink-0 items-center justify-center rounded-full active:opacity-60 ${disabled ? "opacity-40" : ""} ${className}`}
    >
      <Icon name={icon} size={size} className={iconClassName} />
    </Pressable>
  );
}
