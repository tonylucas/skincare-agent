import i18n from "@/i18n";

// Date and text helpers, in the app's language.

/** "mardi" → "Mardi". */
export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "22 sept.", for headers and chips. */
export function shortDate(iso: string | undefined): string {
  return iso ? new Date(iso).toLocaleDateString(i18n.language, { day: "numeric", month: "short" }) : "";
}

/** "22 septembre", with the year when it is not the current one. */
export function formatDay(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  const sameYear = date.getFullYear() === now.getFullYear();
  return new Intl.DateTimeFormat(i18n.language, {
    day: "numeric",
    month: "long",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(date);
}

/** "Jeudi 24 septembre". */
export function formatToday(date: Date = new Date()): string {
  return capitalize(
    new Intl.DateTimeFormat(i18n.language, { weekday: "long", day: "numeric", month: "long" }).format(date),
  );
}

/** "tony@exemple.fr" -> "t•••@exemple.fr", as in the Compte footer and on the confirmation screen. */
export function maskEmail(email: string): string {
  const at = email.indexOf("@");
  return at < 1 ? email : `${email[0]}•••${email.slice(at)}`;
}
