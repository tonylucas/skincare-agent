import { router } from "expo-router";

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
        ? trial ? undefined : "Retiré"
        : added?.has(item.name)
          ? "Nouveau"
          : item.skipped
            ? "Sauté"
            : item.extra && day
              ? `Le ${day.name}`
              : undefined,
    }));
  };
  const scope = day?.day ?? "all";

  const onPress = (moment: Moment, step: Step) => {
    // A single day's edits offer "Annuler"; every day's keep a struck-out row for that.
    const said = (what: string) => (day ? `${step.name} ${what} le ${day.name}` : undefined);
    if (step.removed) return edit(restoreItem(week, saved, moment, step.name, scope), said("remis"));
    if (!day || step.only) return edit(removeItem(week, moment, step.name, scope), said("retiré"));
    edit(setActive(week, moment, step.name, !step.active, day.day), said(step.active ? "sauté" : "remis"));
  };
  const stepLabel = (step: Step) => {
    if (step.removed) return `${step.name}, retiré, pas encore enregistré. Toucher pour le remettre`;
    if (!day) return `${step.name}. Toucher pour le retirer de la routine`;
    if (step.skipped) return `${step.name}, sauté le ${day.name}. Toucher pour le remettre`;
    if (step.only) return `${step.name}, seulement le ${day.name}. Toucher pour le retirer`;
    return `${step.name}${step.active ? "" : ", désactivé"}. Toucher pour le ${step.active ? "désactiver" : "réactiver"} le ${day.name}`;
  };
  const removeLabel = (step: Step) => {
    if (!day) return `Retirer ${step.name}`;
    return step.only ? `Retirer ${step.name} le ${day.name}` : `Sauter ${step.name} le ${day.name}`;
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
        <Fine icon="info">
          {`Seulement le ${day.name} : tes autres jours ne bougent pas. Touche un produit de ta base pour le sauter ce jour-là.`}
        </Fine>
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
          restoreLabel={trial ? "Annuler" : "Remettre"}
        />
      ))}
      {MOMENTS.some((m) => stepsOf(m).some((s) => s.removed)) ? (
        <Fine icon="info">Un produit retiré reste dans Mes produits.</Fine>
      ) : null}
    </>
  );
}
