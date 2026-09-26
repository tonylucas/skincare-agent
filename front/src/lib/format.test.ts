import { formatDay, formatToday, hostOf, maskEmail, sameInstant } from "./format";

test("hostOf keeps only the domain of a source", () => {
  expect(hostOf("https://www.incidecoder.com/products/x?y=1")).toBe("incidecoder.com");
  expect(hostOf("http://skinsort.com")).toBe("skinsort.com");
  expect(hostOf("not a url")).toBe("not a url");
});

test("dates read as in the mockups", () => {
  expect(formatToday(new Date(2026, 8, 24))).toBe("Jeudi 24 septembre");
  expect(formatDay("2026-09-22T10:00:00Z", new Date(2026, 8, 26))).toBe("22 septembre");
  expect(formatDay("2025-09-22T10:00:00Z", new Date(2026, 8, 26))).toBe("22 septembre 2025");
});

test("maskEmail keeps the first letter and the domain", () => {
  expect(maskEmail("tony@exemple.fr")).toBe("t•••@exemple.fr");
  expect(maskEmail("nope")).toBe("nope");
});

test("sameInstant matches a job's analysis_created_at with the stored analysis", () => {
  expect(sameInstant("2026-09-26T18:05:22.123456+00:00", "2026-09-26T18:05:22.123456Z")).toBe(true);
  expect(sameInstant("2026-09-26T20:05:22+02:00", "2026-09-26T18:05:22Z")).toBe(true);
  expect(sameInstant("2026-09-26T18:05:23Z", "2026-09-26T18:05:22Z")).toBe(false);
  expect(sameInstant("3", "3")).toBe(true);
  expect(sameInstant("nope", "also nope")).toBe(false);
});
