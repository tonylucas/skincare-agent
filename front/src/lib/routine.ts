import type { Day, DayRoutine, RoutineItem } from "@/api/types";

import { DAYS } from "./days";

// The routine is stored as 7 full days; "every day + exceptions" is derived here, never stored.

export type Moment = "morning" | "evening";
export type Item = RoutineItem;
export type Week = Record<Day, { morning: Item[]; evening: Item[] }>;
/** Where an edit applies: every day, or a single one. */
export type Scope = Day | "all";
/** What one day changes against the base, in active products. */
export type Exception = { added: string[]; removed: string[] };
export type DayTag = Item & { /** Not part of the base: only on this day. */ only: boolean };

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
 * Products present on all 7 days, in order of first appearance. A product disabled on
 * some days stays in the base (the mockup's "sans Rétinol" on Tuesday): its base state
 * is the one it has on most days.
 */
export function baseOf(week: Week, moment: Moment): Item[] {
  const names = new Map<string, number>();
  for (const day of WEEK) for (const item of week[day][moment]) names.set(item.name, 0);
  const base: Item[] = [];
  for (const name of names.keys()) {
    const found = WEEK.map((day) => week[day][moment].find((i) => i.name === name));
    if (found.some((i) => !i)) continue;
    const activeDays = found.filter((i) => i!.active).length;
    base.push({ name, active: activeDays * 2 > WEEK.length });
  }
  return base;
}

const activeNames = (items: Item[]) => items.filter((i) => i.active).map((i) => i.name);

/** Active products added on that day, and base products it goes without. */
export function exceptionOf(week: Week, moment: Moment, day: Day, base = baseOf(week, moment)): Exception {
  const onDay = activeNames(week[day][moment]);
  const inBase = activeNames(base);
  return {
    added: onDay.filter((n) => !inBase.includes(n)),
    removed: inBase.filter((n) => !onDay.includes(n)),
  };
}

export const hasChange = (e: Exception) => e.added.length > 0 || e.removed.length > 0;

/** "+ Exfoliant AHA 7 %, sans Rétinol 0,2 %". */
export function describeException({ added, removed }: Exception): string {
  const parts = [];
  if (added.length) parts.push(`+ ${added.join(", ")}`);
  if (removed.length) parts.push(`sans ${removed.join(", sans ")}`);
  return parts.join(", ");
}

/** Days with at least one change, morning or evening: the day selector's dots. */
export function changedDays(week: Week): Day[] {
  const bases = { morning: baseOf(week, "morning"), evening: baseOf(week, "evening") };
  return WEEK.filter((day) => MOMENTS.some((m) => hasChange(exceptionOf(week, m, day, bases[m]))));
}

/** A single day's tags: the base first, in base order, then what only this day has. */
export function dayTags(week: Week, moment: Moment, day: Day): DayTag[] {
  const base = baseOf(week, moment);
  const items = week[day][moment];
  const inBase = base.map((b) => ({ ...(items.find((i) => i.name === b.name) ?? b), only: false }));
  const only = items.filter((i) => !base.some((b) => b.name === i.name)).map((i) => ({ ...i, only: true }));
  return [...inBase, ...only];
}

/** The week back from its base and exceptions (inverse of baseOf + exceptionOf). */
export function rebuildWeek(
  base: Record<Moment, Item[]>,
  exceptions: Record<Day, Record<Moment, Exception>>,
): Week {
  const week = toWeek(undefined);
  for (const day of WEEK) {
    for (const m of MOMENTS) {
      const { added, removed } = exceptions[day][m];
      const kept = base[m].map((b) => ({
        name: b.name,
        active: (b.active && !removed.includes(b.name)) || added.includes(b.name),
      }));
      const extra = added.filter((n) => !base[m].some((b) => b.name === n));
      week[day][m] = [...kept, ...extra.map((name) => ({ name, active: true }))];
    }
  }
  return week;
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

/** "il y a 2 min", as the routine header shows the last save. */
// ponytail: fixed at render time, no ticking clock; add a 1-min interval if it goes stale on screen.
export function savedAgo(iso: string | undefined, now = Date.now()): string {
  if (!iso) return "";
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
  if (minutes < 1) return "à l’instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "hier" : `il y a ${days} jours`;
}
