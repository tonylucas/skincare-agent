import type { Day } from "@/api/types";

import { DAYS } from "./days";
import { MOMENTS, type Moment, type Week } from "./routine";

// "Mes produits": the stored list (user_products) plus whatever the routine and the live
// trials hold, grouped by where each product is used. Derived here, never stored.

/** Where a product sits in one version: a moment, its step, on which days. */
export type Use = {
  version: number;
  trial: boolean;
  moment: Moment;
  /** 1-based step among the products applied that day, null when disabled everywhere. */
  step: number | null;
  days: Day[];
};

export type Product = { name: string; uses: Use[] };

/** A version as the list reads it. */
export type Source = { version: number; trial: boolean; week: Week };

export function usesOf(name: string, sources: readonly Source[]): Use[] {
  const uses: Use[] = [];
  for (const { version, trial, week } of sources) {
    for (const moment of MOMENTS) {
      const days = DAYS.map((d) => d.day).filter((day) => week[day][moment].some((i) => i.name === name));
      if (!days.length) continue;
      const applied = days.find((day) => week[day][moment].find((i) => i.name === name)!.active);
      const step = applied
        ? week[applied][moment].filter((i) => i.active).findIndex((i) => i.name === name) + 1
        : null;
      uses.push({ version, trial, moment, step, days });
    }
  }
  return uses;
}

/** "chaque jour", "sauf mardi", "lundi, jeudi". */
export function daysText(days: readonly Day[]): string {
  if (days.length === DAYS.length) return "chaque jour";
  const names = (list: readonly Day[]) => DAYS.filter((d) => list.includes(d.day)).map((d) => d.name).join(", ");
  const missing = DAYS.map((d) => d.day).filter((d) => !days.includes(d));
  return missing.length <= 3 ? `sauf ${names(missing)}` : names(days);
}

/** The three groups of the list; the routine's in routine order (morning steps, then evening). */
export function groupProducts(owned: readonly string[], sources: readonly Source[]) {
  const names = new Set(owned);
  for (const { week } of sources) {
    for (const day of Object.values(week)) for (const m of MOMENTS) for (const i of day[m]) names.add(i.name);
  }
  const products = [...names].map((name) => ({ name, uses: usesOf(name, sources) }));
  const inRoutine = (p: Product) => p.uses.some((u) => !u.trial);
  const rank = (p: Product) => {
    const u = p.uses.find((x) => !x.trial)!;
    return (u.moment === "morning" ? 0 : 100) + (u.step ?? 99);
  };
  const byName = (a: Product, b: Product) => a.name.localeCompare(b.name, "fr");
  return {
    routine: products.filter(inRoutine).sort((a, b) => rank(a) - rank(b) || byName(a, b)),
    trialOnly: products.filter((p) => !inRoutine(p) && p.uses.length > 0).sort(byName),
    unused: products.filter((p) => p.uses.length === 0).sort(byName),
  };
}
