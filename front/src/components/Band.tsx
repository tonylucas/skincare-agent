import { createContext, useContext, type ReactNode } from "react";
import { Text, View } from "react-native";

import { Icon } from "./Icon";

type Moment = "am" | "pm";

const BandContext = createContext<Moment | null>(null);

/** The band a Tag sits in, if any: its colours follow the band. */
export function useBand(): Moment | null {
  return useContext(BandContext);
}

type BandProps = {
  moment: Moment;
  /** "Matin" or "Soir". */
  title: string;
  /** Right-aligned caption, e.g. "chaque jour". */
  caption?: string;
  /** Usually Tags: they wrap like the mockup's .tags. */
  children?: ReactNode;
};

/** The mockup's .band: dawn for the morning, night for the evening. */
export function Band({ moment, title, caption, children }: BandProps) {
  const am = moment === "am";
  const fg = am ? "text-dawn-ink" : "text-night-ink";
  return (
    <BandContext.Provider value={moment}>
      <View className={`shrink-0 gap-3 rounded-3xl px-3.5 pb-4 pt-3.5 ${am ? "bg-dawn" : "bg-night"}`}>
        <View className="flex-row items-center gap-2 px-1" accessibilityRole="header">
          <Icon name={am ? "sun" : "moon"} size={20} className={fg} />
          <Text className={`font-sans-semibold text-[17px] leading-[22px] ${fg}`}>{title}</Text>
          {caption ? <Text className={`ml-auto font-sans-medium text-[13px] ${fg}`}>{caption}</Text> : null}
        </View>
        <View className="flex-row flex-wrap gap-2">{children}</View>
      </View>
    </BandContext.Provider>
  );
}
