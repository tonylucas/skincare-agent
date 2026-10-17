/** The three fields as typed, "" while empty. */
export type BirthDateInput = { day: string; month: string; year: string };

export const EMPTY_BIRTH_DATE: BirthDateInput = { day: "", month: "", year: "" };

/**
 * "1990-05-17" for a date that exists on the calendar (no 31 April, 29 February of leap
 * years only), after 1900 and before today (the API counts today in Paris), else null: the API refuses anything else.
 */
export function birthDateIso({ day, month, year }: BirthDateInput, today = new Date()): string | null {
  if (!/^\d{1,2}$/.test(day.trim()) || !/^\d{1,2}$/.test(month.trim()) || !/^\d{4}$/.test(year.trim())) return null;
  const [d, m, y] = [Number(day), Number(month), Number(year)];
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  if (y <= 1900 || date >= new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()))) return null;
  return `${year.trim()}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** "17/05/1990" from "1990-05-17". */
export function formatBirthDate(iso: string): string {
  return iso.split("-").reverse().join("/");
}

/**
 * Under 18 on `today` (local calendar): hides analysis, trial and chat. Display only: the
 * API refuses them on its own (docs/GUARDRAILS.md). False while the date is unknown.
 */
export function isMinor(iso: string | null | undefined, today = new Date()): boolean {
  if (!iso) return false;
  const [y, m, d] = iso.split("-").map(Number);
  const birthdayPassed = today.getMonth() + 1 > m || (today.getMonth() + 1 === m && today.getDate() >= d);
  return today.getFullYear() - y - (birthdayPassed ? 0 : 1) < 18;
}
