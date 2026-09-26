// French date and text helpers, as the mockups write them.

/** "mardi" → "Mardi". */
export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "22 sept.", for headers and chips. */
export function shortDate(iso: string | undefined): string {
  return iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : "";
}

/** "22 septembre", in sentences. */
export function longDate(iso: string | undefined): string {
  return iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }) : "";
}

/** "22 septembre", with the year when it is not the current one. */
export function formatDay(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  const sameYear = date.getFullYear() === now.getFullYear();
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "long",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(date);
}

/** "Jeudi 24 septembre". */
export function formatToday(date: Date = new Date()): string {
  return capitalize(
    new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }).format(date),
  );
}

/** "https://www.incidecoder.com/products/x" -> "incidecoder.com". */
export function hostOf(url: string): string {
  return url.replace(/^[a-z]+:\/\/(www\.)?/i, "").split(/[/?#]/)[0] || url;
}

/** "tony@exemple.fr" -> "t•••@exemple.fr", as in the Compte footer and on the confirmation screen. */
export function maskEmail(email: string): string {
  const at = email.indexOf("@");
  return at < 1 ? email : `${email[0]}•••${email.slice(at)}`;
}

/** Same moment, whatever the spelling: Postgres writes "+00:00" where the store JSON may write "Z". */
export function sameInstant(a: string, b: string): boolean {
  if (a === b) return true;
  const time = Date.parse(a);
  return !Number.isNaN(time) && time === Date.parse(b);
}
