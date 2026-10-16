import { formatDay, formatToday, maskEmail } from "./format";

test("dates read as in the mockups", () => {
  expect(formatToday(new Date(2026, 8, 24))).toBe("Jeudi 24 septembre");
  expect(formatDay("2026-09-22T10:00:00Z", new Date(2026, 8, 26))).toBe("22 septembre");
  expect(formatDay("2025-09-22T10:00:00Z", new Date(2026, 8, 26))).toBe("22 septembre 2025");
});

test("maskEmail keeps the first letter and the domain", () => {
  expect(maskEmail("tony@exemple.fr")).toBe("t•••@exemple.fr");
  expect(maskEmail("nope")).toBe("nope");
});
