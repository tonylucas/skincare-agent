import { birthDateIso, formatBirthDate, isMinor } from "./birthDate";

test("only a date of the calendar is sent", () => {
  expect(birthDateIso({ day: "17", month: "5", year: "1990" })).toBe("1990-05-17");
  expect(birthDateIso({ day: " 1", month: "01 ", year: "2000" })).toBe("2000-01-01");
  expect(birthDateIso({ day: "29", month: "2", year: "2008" })).toBe("2008-02-29");
  expect(birthDateIso({ day: "29", month: "2", year: "2009" })).toBeNull();
  expect(birthDateIso({ day: "31", month: "4", year: "1990" })).toBeNull();
  expect(birthDateIso({ day: "17", month: "13", year: "1990" })).toBeNull();
  expect(birthDateIso({ day: "17", month: "5", year: "90" })).toBeNull();
  expect(birthDateIso({ day: "", month: "5", year: "1990" })).toBeNull();
});

test("the account shows it the French way", () => {
  expect(formatBirthDate("1990-05-17")).toBe("17/05/1990");
});

test("isMinor turns false on the 18th birthday", () => {
  const today = new Date(2026, 9, 17);
  expect(isMinor("2008-10-18", today)).toBe(true);
  expect(isMinor("2008-10-17", today)).toBe(false);
  expect(isMinor("1990-05-17", today)).toBe(false);
  expect(isMinor(null, today)).toBe(false);
});
