import { Pressable, Text } from "react-native";

import { useBand } from "./Band";
import { Icon } from "./Icon";

type Variant = "normal" | "add" | "inactive";

// [container, text] per place: outside a band, in the morning band, in the evening band.
const STYLES: Record<"none" | "am" | "pm", Record<Variant, [string, string]>> = {
  none: {
    normal: ["bg-surface", "text-ink"],
    add: ["border-[1.5px] border-ink", "text-ink"],
    inactive: ["border-[1.5px] border-dashed border-ink3", "text-ink2 line-through"],
  },
  am: {
    normal: ["bg-dawn-tag", "text-dawn-tag-ink"],
    // Dark mode: the mockup's `.s.dark .band.am .tag` also fills the add tag.
    add: ["border-[1.5px] border-dawn-ink dark:bg-dawn-tag", "text-dawn-ink"],
    inactive: ["border-[1.5px] border-dashed border-dawn-ink", "text-dawn-ink line-through opacity-70"],
  },
  pm: {
    normal: ["bg-night-tag border border-night-line", "text-night-ink"],
    add: ["border-[1.5px] border-night-ink", "text-night-ink"],
    inactive: ["border-[1.5px] border-dashed border-night-line", "text-night-ink line-through opacity-70"],
  },
};

type TagProps = {
  label: string;
  /** "add" is the outlined "+ Ajouter"; "inactive" a product kept but not used that day. */
  variant?: Variant;
  onPress?: () => void;
  accessibilityLabel?: string;
};

/** The mockup's .tag, a product in the routine. Takes the band's colours inside a Band. */
export function Tag({ label, variant = "normal", onPress, accessibilityLabel }: TagProps) {
  const [box, text] = STYLES[useBand() ?? "none"][variant];
  const iconColor = text.split(" ")[0];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      className={`min-h-11 max-w-full flex-row items-center gap-1.5 rounded-[22px] px-3.5 active:opacity-70 ${box}`}
    >
      {variant === "add" ? <Icon name="plus" size={18} className={iconColor} /> : null}
      {/* Canonical product names run long: one line, cut at the end; the label keeps it whole. */}
      <Text
        numberOfLines={1}
        className={`shrink text-[15px] leading-5 ${variant === "add" ? "font-sans-semibold" : "font-sans-medium"} ${text}`}
      >
        {label}
      </Text>
    </Pressable>
  );
}
