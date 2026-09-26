import { Pressable, Text, View } from "react-native";

import type { Day } from "@/api/types";
import { DAYS } from "@/lib/days";

export type DayChoice = Day | "all";

type DaySelectorProps = {
  value: DayChoice;
  onChange: (value: DayChoice) => void;
  /** Days that differ from the everyday base: they get the accent dot. */
  changed: readonly Day[];
};

/** The mockup's .days: "Chaque jour" then L M M J V S D. */
export function DaySelector({ value, onChange, changed }: DaySelectorProps) {
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel="Jour affiché"
      className="flex-row gap-0.5 rounded-[20px] border border-line bg-surface p-1"
    >
      <DayButton label="Chaque jour" spoken="Chaque jour" on={value === "all"} onPress={() => onChange("all")} wide />
      {DAYS.map(({ day, letter, name }) => {
        const dot = changed.includes(day);
        return (
          <DayButton
            key={day}
            label={letter}
            spoken={dot ? `${name}, a des changements` : name}
            on={value === day}
            dot={dot}
            onPress={() => onChange(day)}
          />
        );
      })}
    </View>
  );
}

type DayButtonProps = {
  label: string;
  spoken: string;
  on: boolean;
  onPress: () => void;
  dot?: boolean;
  wide?: boolean;
};

function DayButton({ label, spoken, on, onPress, dot, wide }: DayButtonProps) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={spoken}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      className={`min-h-12 items-center justify-center gap-[3px] rounded-2xl ${wide ? "flex-[2.6]" : "flex-1"} ${
        on ? "bg-ink" : ""
      }`}
    >
      <Text
        className={`font-sans-semibold leading-[18px] ${wide ? "text-[14px]" : "text-[15px]"} ${
          on ? "text-on-ink" : "text-ink2"
        }`}
      >
        {label}
      </Text>
      {wide ? null : <View className={`h-[5px] w-[5px] rounded-full ${dot ? (on ? "bg-on-ink" : "bg-accent") : ""}`} />}
    </Pressable>
  );
}
