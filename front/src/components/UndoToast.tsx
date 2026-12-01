import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { sameWeek, type Week } from "@/lib/routine";

// How long "Annuler" stays offered.
const SHOWN_MS = 5000;

/**
 * Wraps a week's `edit`: an edit given a label offers "Annuler" in a toast, which puts the
 * week back as it was. Any other edit, or the week changing elsewhere, withdraws it.
 * Render `toast` in the screen's footer: it floats just above it.
 */
export function useUndo(week: Week, edit: (week: Week) => void) {
  const { t } = useTranslation();
  const [last, setLast] = useState<{ label: string; before: Week; after: Week } | null>(null);
  useEffect(() => {
    if (!last) return;
    const timer = setTimeout(() => setLast(null), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [last]);
  const live = last && sameWeek(last.after, week) ? last : null;

  return {
    edit: (next: Week, label?: string) => {
      edit(next);
      setLast(label ? { label, before: week, after: next } : null);
    },
    toast: live ? (
      <View
        accessibilityLiveRegion="polite"
        role="status"
        className="absolute bottom-full left-5 right-5 mb-2 min-h-12 flex-row items-center gap-3 rounded-2xl bg-ink pl-4"
      >
        <Text className="flex-1 font-sans text-[15px] leading-5 text-on-ink" numberOfLines={2}>
          {live.label}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.undo.label", { change: live.label })}
          onPress={() => {
            edit(live.before);
            setLast(null);
          }}
          className="min-h-12 justify-center px-4 active:opacity-70"
        >
          <Text className="font-sans-bold text-[15px] leading-5 text-on-ink underline">{t("common.undo.action")}</Text>
        </Pressable>
      </View>
    ) : null,
  };
}
