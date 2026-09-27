import { View } from "react-native";

import type { Day } from "@/api/types";
import { Plate } from "@/components/Plate";
import { PlateRow } from "@/components/PlateRow";
import { Text } from "@/components/Text";
import { DAYS } from "@/lib/days";
import { MOMENTS, baseOf, describeException, exceptionOf, hasChange, type Week } from "@/lib/routine";

import { capitalize } from "@/lib/format";

type ChangedDaysProps = { week: Week; onOpen: (day: Day) => void };

/** "Les jours qui changent": one row per day and moment that differs from the base. */
export function ChangedDays({ week, onOpen }: ChangedDaysProps) {
  const bases = { morning: baseOf(week, "morning"), evening: baseOf(week, "evening") };
  const rows = DAYS.flatMap(({ day, name }) =>
    MOMENTS.map((moment) => ({ day, moment, name, change: exceptionOf(week, moment, day, bases[moment]) })),
  ).filter((row) => hasChange(row.change));
  if (!rows.length) return null;

  return (
    <View className="shrink-0 gap-3 pt-2">
      <Text variant="head">Les jours qui changent</Text>
      <Plate>
        {rows.map(({ day, moment, name, change }) => {
          const title = `${capitalize(name)} ${moment === "morning" ? "matin" : "soir"}`;
          const caption = describeException(change);
          return (
            <PlateRow
              key={`${day}-${moment}`}
              title={title}
              caption={caption}
              onPress={() => onOpen(day)}
              accessibilityLabel={`${title} : ${caption}`}
            />
          );
        })}
      </Plate>
    </View>
  );
}
