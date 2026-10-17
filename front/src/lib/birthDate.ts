/** The three fields as typed, "" while empty. */
export type BirthDateInput = { day: string; month: string; year: string };

export const EMPTY_BIRTH_DATE: BirthDateInput = { day: "", month: "", year: "" };

/**
 * "1990-05-17" for a date that exists on the calendar (no 31 April, 29 February of leap
 * years only), else null. The API checks the bounds and decides the age.
 */
export function birthDateIso({ day, month, year }: BirthDateInput): string | null {
  if (!/^\d{1,2}$/.test(day.trim()) || !/^\d{1,2}$/.test(month.trim()) || !/^\d{4}$/.test(year.trim())) return null;
  const [d, m, y] = [Number(day), Number(month), Number(year)];
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return `${year.trim()}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** "17/05/1990" from "1990-05-17". */
export function formatBirthDate(iso: string): string {
  return iso.split("-").reverse().join("/");
}
