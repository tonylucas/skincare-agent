import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FlatList, Modal, Pressable, View } from "react-native";

import { Icon } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { Sheet } from "@/components/Sheet";
import { Text } from "@/components/Text";
import { DAYS } from "@/lib/days";
import { capitalize } from "@/lib/format";
import { changedDays, describeDay, type Scope, type Week } from "@/lib/routine";

type DayScopeProps = { value: Scope; onChange: (value: Scope) => void; week: Week };

/**
 * The mockup's .scope: the day shown, as a pill that opens "Quel jour veux-tu voir ?",
 * a cross back to every day, and how many days have exceptions (the sheet says which).
 */
export function DayScope({ value, onChange, week }: DayScopeProps) {
  const [open, setOpen] = useState(false);
  const { t } = useTranslation();
  const day = DAYS.find((d) => d.day === value);
  const changed = changedDays(week);

  return (
    <View className="shrink-0 flex-row items-center gap-3">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("routine.dayScope.label", { day: day?.name ?? t("products.days.everyDay") })}
        aria-haspopup="dialog"
        onPress={() => setOpen(true)}
        className={`min-h-11 shrink-0 flex-row items-center gap-2 rounded-full pl-3.5 pr-3 active:opacity-70 ${
          day ? "border-[1.5px] border-accent bg-accent-soft" : "border border-line bg-surface"
        }`}
      >
        <Icon name="calendar" size={18} className="text-accent" />
        <Text variant="callout" strong>
          {day ? capitalize(day.name) : t("routine.dayScope.everyDay")}
        </Text>
        <Icon name="down" size={16} />
      </Pressable>
      {day ? (
        <IconButton
          icon="close"
          size={18}
          label={t("routine.dayScope.reset")}
          onPress={() => onChange("all")}
          iconClassName="text-ink2"
          className="-ml-1.5"
        />
      ) : null}
      <Text variant="cap" className="min-w-0 flex-1">
        {day
          ? t("routine.dayScope.dayHint")
          : changed.length
            ? t("routine.dayScope.changedDays", { count: changed.length })
            : null}
      </Text>
      <Modal transparent visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <DayPicker
          value={value}
          week={week}
          onClose={() => setOpen(false)}
          onChange={(next) => {
            onChange(next);
            setOpen(false);
          }}
        />
      </Modal>
    </View>
  );
}

type DayPickerProps = { value: Scope; week: Week; onChange: (value: Scope) => void; onClose: () => void };

/** "Quel jour veux-tu voir ?": every day, then each day with what it changes. */
function DayPicker({ value, week, onChange, onClose }: DayPickerProps) {
  const { t } = useTranslation();
  const rows = [
    { value: "all" as Scope, title: t("routine.dayScope.everyDay"), caption: t("routine.dayScope.base"), changed: false },
    ...DAYS.map(({ day, name }) => {
      const caption = describeDay(week, day);
      return { value: day as Scope, title: capitalize(name), caption, changed: !!caption };
    }),
  ];
  return (
    <Sheet title={t("routine.dayScope.pickerTitle")} onClose={onClose}>
      <View accessibilityRole="radiogroup" accessibilityLabel={t("routine.dayScope.shownDay")} className="-my-2.5">
        <FlatList
          data={rows}
          keyExtractor={(row) => row.value}
          scrollEnabled={false}
          ItemSeparatorComponent={() => <View className="h-px bg-line" />}
          renderItem={({ item: row }) => {
            const checked = row.value === value;
            return (
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked }}
                accessibilityLabel={row.changed ? t("routine.dayScope.rowLabel", { day: row.title, changes: row.caption }) : row.title}
                onPress={() => onChange(row.value)}
                className="min-h-[52px] flex-row items-center gap-3.5 px-0.5 py-1.5 active:opacity-70"
              >
                <View
                  className={`h-6 w-6 items-center justify-center rounded-full border-2 ${checked ? "border-ink" : "border-ink3"}`}
                >
                  {checked ? <View className="h-3 w-3 rounded-full bg-ink" /> : null}
                </View>
                <View className="flex-1 gap-px">
                  <Text className="font-sans-semibold text-[16px] leading-[22px]">{row.title}</Text>
                  {row.caption ? <Text variant="cap">{row.caption}</Text> : null}
                </View>
                {row.changed ? <View className="h-2 w-2 rounded-full bg-accent" /> : null}
              </Pressable>
            );
          }}
        />
      </View>
      <Text variant="cap">{t("routine.dayScope.pickerHint")}</Text>
    </Sheet>
  );
}
