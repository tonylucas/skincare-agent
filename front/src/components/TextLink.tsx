import { Pressable, Text } from "react-native";

import { Icon, type IconName } from "./Icon";

type TextLinkProps = {
  label: string;
  onPress: () => void;
  className?: string;
  /** The mockup's smaller link (15 px text, 16 px chevron), e.g. under a form. */
  small?: boolean;
  /** "forward" navigates; "down"/"up" for a link that unfolds content in place. */
  icon?: IconName;
};

/** The mockup's .link: accent text with a chevron ("Voir l’analyse"). */
export function TextLink({ label, onPress, className = "", small, icon = "forward" }: TextLinkProps) {
  return (
    <Pressable
      accessibilityRole={icon === "forward" ? "link" : "button"}
      accessibilityLabel={label}
      onPress={onPress}
      className={`min-h-11 flex-row items-center gap-1 self-start active:opacity-60 ${className}`}
    >
      <Text className={`font-sans-semibold text-accent ${small ? "text-[15px]" : "text-[16px]"}`}>{label}</Text>
      <Icon name={icon} size={small ? 16 : 18} className="text-accent" />
    </Pressable>
  );
}
