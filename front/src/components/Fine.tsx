import type { ReactNode } from "react";
import { Text, View } from "react-native";

import { Icon, type IconName } from "./Icon";

type FineProps = {
  children: ReactNode;
  /** Omit for plain small print; "check" with iconClassName "text-high" for good news. */
  icon?: IconName;
  iconClassName?: string;
  className?: string;
  /** On the text, e.g. "text-center" for a line centred under a button. */
  textClassName?: string;
};

/** The mockup's .fine: small print, e.g. the non-medical disclaimer. */
export function Fine({ children, icon, iconClassName = "text-ink2", className = "", textClassName = "" }: FineProps) {
  return (
    <View className={`flex-row items-start gap-2 ${className}`}>
      {icon ? (
        <View className="mt-px">
          <Icon name={icon} size={16} className={iconClassName} />
        </View>
      ) : null}
      <Text className={`shrink font-sans text-[13px] leading-[18px] text-ink2 ${textClassName}`}>{children}</Text>
    </View>
  );
}
