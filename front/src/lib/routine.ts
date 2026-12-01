import type { Day, DayRoutine, RoutineItem } from "@/api/types";
import i18n from "@/i18n";

import { DAYS } from "./days";
import { shortDate } from "./format";

// The routine is stored as 7 full days; "every day + exceptions" is derived here, never stored.

export type Moment = "morning" | "evening";
export type Item = RoutineItem;
export type Week = Record<Day, { morning: Item[]; evening: Item[] }>;
/** Where an edit applies: every day, or a single one. */
export type Scope = Day | "all";
/** What one day changes against the base: active products, and their order. */
export type Exception = { added: string[]; removed: string[]; reordered: boolean };
export type DayTag = Item & {
  /** Not part of the base: only on this day. */
  only: boolean;
  /** A base product this day goes without: "Sauté". */
  skipped: boolean;
  /** Applied this day though the base goes without it: badged with the day. */
  extra: boolean;
};

export const MOMENTS: readonly Moment[] = ["morning", "evening"];
const WEEK: readonly Day[] = DAYS.map((d) => d.day);

/** A full week from stored days: missing days or moments become empty lists. */
export function toWeek(days: Record<string, DayRoutine> | undefined): Week {
  return Object.fromEntries(
    WEEK.map((day) => [
      day,
      { morning: [...(days?.[day]?.morning ?? [])], evening: [...(days?.[day]?.evening ?? [])] },
    ]),
  ) as Week;
}

/**
 * Same week, as the API compares before storing a version: all 7 days, both moments,
 * each product's name, active flag and position.
 */
export function sameWeek(a: Week, b: Week): boolean {
  const key = (week: Week) =>
    JSON.stringify(WEEK.map((day) => MOMENTS.map((m) => week[day][m].map((i) => [i.name, i.active]))));
  return key(a) === key(b);
}

/**
 * Old name to new name when `to` is `from` with only product names changed (an analysis
 * replays its renames in place on the version), else null.
 */
export function renamesBetween(from: Week, to: Week): Map<string, string> | null {
  const names = new Map<string, string>();
  for (const day of WEEK) {
    for (const m of MOMENTS) {
      const a = from[day][m];
      const b = to[day][m];
      if (a.length !== b.length) return null;
      for (let i = 0; i < a.length; i++) {
        if (a[i].active !== b[i].active) return null;
        if (a[i].name !== b[i].name) names.set(a[i].name, b[i].name);
      }
    }
  }
  return names;
}

/** The unsaved edit and the stored week it started from. */
export type Draft = { base: Week; week: Week };

/**
 * The draft once the stored week changed under it: renames are replayed onto it, and a
 * draft that now equals the stored week is dropped. Any other change keeps the draft on
 * its old base (the screen then asks to check it). Same object when nothing changes.
 */
export function settleDraft(draft: Draft | null, stored: Week): Draft | null {
  if (!draft) return null;
  if (sameWeek(draft.week, stored)) return null;
  if (sameWeek(draft.base, stored)) return draft;
  const names = renamesBetween(draft.base, stored);
  if (!names) return draft;
  const week = toWeek(undefined);
  for (const day of WEEK) {
    for (const m of MOMENTS) week[day][m] = draft.week[day][m].map((i) => ({ ...i, name: names.get(i.name) ?? i.name }));
  }
  return sameWeek(week, stored) ? null : { base: stored, week };
}

export function isEmptyWeek(week: Week): boolean {
  return WEEK.every((day) => MOMENTS.every((m) => week[day][m].length === 0));
}

/**
 * Products present on all 7 days, in the order most days apply them. A product disabled
 * on some days stays in the base (the mockup's "sans Rétinol" on Tuesday): its base state
 * is the one it has on most days.
 */
export function baseOf(week: Week, moment: Moment): Item[] {
  const names = new Map<string, number>();
  for (const day of WEEK) for (const item of week[day][moment]) names.set(item.name, 0);
  const inBase = [...names.keys()].filter((name) => WEEK.every((day) => week[day][moment].some((i) => i.name === name)));
  // Each day's order of those products; the most frequent wins, the earliest day on a tie.
  const orders = WEEK.map((day) => week[day][moment].map((i) => i.name).filter((n) => inBase.includes(n)));
  const count = (order: string[]) => orders.filter((o) => o.join("\n") === order.join("\n")).length;
  const order = orders.reduce((best, o) => (count(o) > count(best) ? o : best), orders[0]);
  return order.map((name) => {
    const activeDays = WEEK.filter((day) => week[day][moment].find((i) => i.name === name)!.active).length;
    return { name, active: activeDays * 2 > WEEK.length };
  });
}

export const activeNames = (items: Item[]) => items.filter((i) => i.active).map((i) => i.name);

/** Active products added on that day, base products it goes without, and a changed order. */
export function exceptionOf(week: Week, moment: Moment, day: Day, base = baseOf(week, moment)): Exception {
  const onDay = activeNames(week[day][moment]);
  const inBase = activeNames(base);
  const baseNames = base.map((b) => b.name);
  const dayOrder = week[day][moment].map((i) => i.name).filter((n) => baseNames.includes(n));
  return {
    added: onDay.filter((n) => !inBase.includes(n)),
    removed: inBase.filter((n) => !onDay.includes(n)),
    reordered: dayOrder.join("\n") !== baseNames.join("\n"),
  };
}

export const hasChange = (e: Exception) => e.added.length > 0 || e.removed.length > 0 || e.reordered;

/** "+ Exfoliant AHA 7 %, sans Rétinol 0,2 %, dans un autre ordre". */
export function describeException({ added, removed, reordered }: Exception): string {
  const parts = [];
  if (added.length) parts.push(i18n.t("routine.exception.added", { products: added.join(", ") }));
  if (removed.length) parts.push(removed.map((product) => i18n.t("routine.exception.removed", { product })).join(", "));
  if (reordered) parts.push(i18n.t("routine.exception.reordered"));
  return parts.join(", ");
}

/** "Soir : + Exfoliant AHA 7 %, sans Rétinol 0,2 %": what a day changes, both moments. */
export function describeDay(week: Week, day: Day): string {
  return MOMENTS.map((m) => [m, describeException(exceptionOf(week, m, day))] as const)
    .filter(([, text]) => text)
    .map(([m, text]) => i18n.t("routine.exception.dayMoment", { moment: i18n.t(`common.moments.${m}`), changes: text }))
    .join(" · ");
}

/** Days with at least one change, morning or evening: the day picker's dots. */
export function changedDays(week: Week): Day[] {
  const bases = { morning: baseOf(week, "morning"), evening: baseOf(week, "evening") };
  return WEEK.filter((day) => MOMENTS.some((m) => hasChange(exceptionOf(week, m, day, bases[m]))));
}

/** Products used somewhere in `to` and nowhere in `from`, and the reverse: the sheet after a save. */
export function productChanges(from: Week, to: Week): { added: number; removed: number } {
  const used = (week: Week) =>
    new Set(WEEK.flatMap((day) => MOMENTS.flatMap((m) => activeNames(week[day][m]))));
  const [before, after] = [used(from), used(to)];
  return {
    added: [...after].filter((n) => !before.has(n)).length,
    removed: [...before].filter((n) => !after.has(n)).length,
  };
}

/** A single day's products in the order it applies them, each compared with the base. */
export function dayTags(week: Week, moment: Moment, day: Day): DayTag[] {
  const base = baseOf(week, moment);
  return week[day][moment].map((i) => {
    const inBase = base.find((b) => b.name === i.name);
    return { ...i, only: !inBase, skipped: !!inBase?.active && !i.active, extra: i.active && !inBase?.active };
  });
}

/** Products of `items` missing from `from` (the routine a trial starts from): badged "Nouveau". */
export function addedFrom(from: Item[], items: Item[]): Set<string> {
  const before = new Set(from.map((item) => item.name));
  return new Set(items.filter((item) => !before.has(item.name)).map((item) => item.name));
}

function edit(week: Week, moment: Moment, scope: Scope, change: (items: Item[]) => Item[]): Week {
  const next = toWeek(week);
  for (const day of scope === "all" ? WEEK : [scope]) next[day] = { ...next[day], [moment]: change(next[day][moment]) };
  return next;
}

/** Adds an active product (or reactivates it where it already is). */
export function addItem(week: Week, moment: Moment, name: string, scope: Scope): Week {
  return edit(week, moment, scope, (items) =>
    items.some((i) => i.name === name)
      ? items.map((i) => (i.name === name ? { ...i, active: true } : i))
      : [...items, { name, active: true }],
  );
}

export function removeItem(week: Week, moment: Moment, name: string, scope: Scope): Week {
  return edit(week, moment, scope, (items) => items.filter((i) => i.name !== name));
}

/** Disables or re-enables a product; a missing one is added with that state. */
export function setActive(week: Week, moment: Moment, name: string, active: boolean, scope: Scope): Week {
  return edit(week, moment, scope, (items) =>
    items.some((i) => i.name === name)
      ? items.map((i) => (i.name === name ? { ...i, active } : i))
      : [...items, { name, active }],
  );
}

/**
 * `items` plus what `saved` had and they lost, back at its saved place and flagged
 * `removed`: an unsaved removal stays on screen, struck out, until it is saved or undone.
 */
export function withRemoved<T extends Item>(saved: T[], items: T[]): (T & { removed: boolean })[] {
  const out = items.map((item) => ({ ...item, removed: false }));
  saved.forEach((item, index) => {
    if (!items.some((i) => i.name === item.name)) out.splice(index, 0, { ...item, removed: true });
  });
  return out;
}

/** Puts back a product the draft removed, where `saved` had it, on each day of the scope. */
export function restoreItem(week: Week, saved: Week, moment: Moment, name: string, scope: Scope): Week {
  const next = toWeek(week);
  for (const day of scope === "all" ? WEEK : [scope]) {
    const items = next[day][moment];
    const index = saved[day][moment].findIndex((i) => i.name === name);
    if (index < 0 || items.some((i) => i.name === name)) continue;
    next[day] = { ...next[day], [moment]: [...items.slice(0, index), saved[day][moment][index], ...items.slice(index)] };
  }
  return next;
}

/**
 * The moment's products in the order `names` gives. On a single day, that day's list. For
 * every day, `names` is the new base order: each day puts its base products in that order,
 * in the slots they held, and keeps what only it has where it was.
 */
export function reorder(week: Week, moment: Moment, names: string[], scope: Scope): Week {
  return edit(week, moment, scope, (items) => {
    const moved = names.filter((n) => items.some((i) => i.name === n));
    const byName = new Map(items.map((i) => [i.name, i]));
    let next = 0;
    return items.map((item) => (moved.includes(item.name) ? byName.get(moved[next++])! : item));
  });
}

/** "aujourd’hui", "hier" or "le 24 sept.": the day a version was saved, under « Ma routine ». */
export function savedDay(iso: string, now = new Date()): string {
  const day = (d: Date) => d.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const saved = new Date(iso);
  if (day(saved) === day(now)) return i18n.t("routine.savedDay.today");
  return day(saved) === day(yesterday) ? i18n.t("routine.savedDay.yesterday") : i18n.t("routine.savedDay.date", { date: shortDate(iso) });
}
