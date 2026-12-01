import { router } from "expo-router";
import { useTranslation } from "react-i18next";

import type { Day } from "@/api/types";
import { Fine } from "@/components/Fine";
import {
  MOMENTS, addedFrom, baseOf, dayTags, removeItem, reorder, restoreItem, setActive, withRemoved,
  type Moment, type Week,
} from "@/lib/routine";

import { OrderedBand, type Step } from "./OrderedBand";

type RoutineEditorProps = {
  week: Week;
  /** `label` names a single day's edit, for its "Annuler" toast. */
  edit: (week: Week, label?: string) => void;
  /** A single day, or null for every day (the base). */
  day: { day: Day; name: string } | null;
  /** The week before these edits: what they removed stays shown, struck out, until saved. */
  saved: Week;
  /** The routine a trial starts from: what it adds is badged, outlines are left out. */
  from?: Week;
  /** Opens the add sheet on the trial rather than on the routine. */
  trial?: boolean;
};

/** Both moments as ordered, editable steps: every day (the base) or a single day. */
export function RoutineEditor({ week, edit, day, saved, from, trial }: RoutineEditorProps) {
  const { t } = useTranslation();
  const listOf = (w: Week, moment: Moment) =>
    day
      ? dayTags(w, moment, day.day)
      : baseOf(w, moment).map((item) => ({ ...item, only: false, skipped: false, extra: false }));
  const stepsOf = (moment: Moment): Step[] => {
    const items = listOf(week, moment);
    const added = from ? addedFrom(listOf(from, moment), items) : null;
    return withRemoved(listOf(saved, moment), items).map((item) => ({
      ...item,
      // A trial's removal is said by its "Annuler" alone (V2F-04).
      badge: item.removed
        ? trial ? undefined : t("routine.editor.badge.removed")
        : added?.has(item.name)
          ? t("routine.editor.badge.new")
          : item.skipped
            ? t("routine.editor.badge.skipped")
            : item.extra && day
              ? t("routine.editor.badge.day", { day: day.name })
              : undefined,
    }));
  };
  const scope = day?.day ?? "all";

  const onPress = (moment: Moment, step: Step) => {
    // A single day's edits offer "Annuler"; every day's keep a struck-out row for that.
    const said = (what: "restored" | "removed" | "skipped") =>
      day ? t(`routine.editor.toast.${what}`, { product: step.name, day: day.name }) : undefined;
    if (step.removed) return edit(restoreItem(week, saved, moment, step.name, scope), said("restored"));
    if (!day || step.only) return edit(removeItem(week, moment, step.name, scope), said("removed"));
    edit(setActive(week, moment, step.name, !step.active, day.day), said(step.active ? "skipped" : "restored"));
  };
  const stepLabel = (step: Step) => {
    const product = step.name;
    if (step.removed) return t("routine.editor.stepLabel.removed", { product });
    if (!day) return t("routine.editor.stepLabel.base", { product });
    if (step.skipped) return t("routine.editor.stepLabel.skipped", { product, day: day.name });
    if (step.only) return t("routine.editor.stepLabel.only", { product, day: day.name });
    return step.active
      ? t("routine.editor.stepLabel.active", { product, day: day.name })
      : t("routine.editor.stepLabel.inactive", { product, day: day.name });
  };
  const removeLabel = (step: Step) => {
    if (!day) return t("routine.editor.removeLabel.base", { product: step.name });
    return step.only
      ? t("routine.editor.removeLabel.only", { product: step.name, day: day.name })
      : t("routine.editor.removeLabel.skip", { product: step.name, day: day.name });
  };
  const add = (moment: Moment) =>
    router.push({
      pathname: "/add-product",
      params: { moment, ...(day ? { day: day.day } : {}), ...(trial ? { trial: "1" } : {}) },
    });

  return (
    <>
      {/* Every day's help is the screen's: the routine's edit banner, the trial's line under the list. */}
      {day ? (
        <Fine icon="info">{t("routine.editor.dayHint", { day: day.name })}</Fine>
      ) : null}
      {MOMENTS.map((moment) => (
        <OrderedBand
          key={moment}
          moment={moment}
          caption={day?.name}
          steps={stepsOf(moment)}
          onReorder={(names) => edit(reorder(week, moment, names, scope))}
          onPress={(step) => onPress(moment, step)}
          stepLabel={stepLabel}
          removeLabel={removeLabel}
          onAdd={() => add(moment)}
          restoreLabel={trial ? t("common.cancel") : t("routine.editor.restore")}
        />
      ))}
      {MOMENTS.some((m) => stepsOf(m).some((s) => s.removed)) ? (
        <Fine icon="info">{t("routine.editor.removedStays")}</Fine>
      ) : null}
    </>
  );
}
