import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

import { Band } from "@/components/Band";
import type { Day } from "@/api/types";
import { MOMENTS, baseOf, dayTags, type Week } from "@/lib/routine";

type RoutineListProps = {
  week: Week;
  /** A single day, or null for every day (the base). */
  day: { day: Day; name: string } | null;
};

/**
 * The refonte's A1: both moments read only, a numbered list ruled by hairlines. A product
 * this day goes without is struck out, unnumbered; one only this day says so.
 */
export function RoutineList({ week, day }: RoutineListProps) {
  const { t } = useTranslation();
  return MOMENTS.map((moment) => {
    const items = day ? dayTags(week, moment, day.day) : baseOf(week, moment);
    const ink = moment === "morning" ? "text-dawn-ink" : "text-night-ink";
    // The hairline is the band's ink, faded: colour tokens are CSS variables, no alpha suffix.
    const rule = moment === "morning" ? "bg-dawn-ink" : "bg-night-ink";
    let n = 0;
    return (
      <Band
        key={moment}
        moment={moment === "morning" ? "am" : "pm"}
        title={t(`common.moments.${moment}`)}
        caption={day?.name}
      >
        <View className="w-full px-1">
          {items.length ? null : <Text className={`py-3 font-sans text-[15px] opacity-70 ${ink}`}>{t("routine.list.empty")}</Text>}
          {items.map((item, i) => {
            const only = day && "only" in item && item.only;
            return (
              <View key={item.name}>
                {i ? <View className={`h-px opacity-20 ${rule}`} /> : null}
                <View className="flex-row items-baseline gap-3.5 py-3">
                  <Text className={`w-3.5 font-sans-bold text-[14px] opacity-70 ${ink}`}>
                    {item.active ? ++n : "–"}
                  </Text>
                  <Text
                    className={`flex-1 font-sans-medium text-[17px] leading-[23px] ${ink} ${item.active ? "" : "line-through opacity-70"}`}
                  >
                    {item.name}
                    {only ? <Text className="font-sans text-[14px] opacity-70">{`  ${t("routine.list.only", { day: day.name })}`}</Text> : null}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      </Band>
    );
  });
}
