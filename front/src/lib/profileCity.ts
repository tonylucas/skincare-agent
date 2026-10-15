// The city has no column: it rides at the end of the free-text profile, where the model reads it too.
const CITY = /\n?Ville : (.*)$/;

/** Splits the stored profile into the free text and the city line, if any. */
export function splitCity(stored: string): { profile: string; city: string } {
  const match = stored.match(CITY);
  return match
    ? { profile: stored.slice(0, match.index).trim(), city: match[1].trim() }
    : { profile: stored.trim(), city: "" };
}

/** The stored profile: the free text, then "Ville : …" on its own line. */
export function joinCity(profile: string, city: string): string {
  const text = profile.trim();
  const place = city.trim().replace(/\s+/g, " ");
  if (!place) return text;
  return text ? `${text}\nVille : ${place}` : `Ville : ${place}`;
}
