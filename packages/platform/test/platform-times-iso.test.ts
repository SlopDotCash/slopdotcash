// spec/backend/identity.md, "Time advances and the hourly job removes only expired rows"
import { expect, it } from "vitest";
import { isoFromMillis, millisFromIso } from "../src/times.ts";

it(`reads a real ISO instant and refuses a day that does not exist (spec/backend/identity.md, "Time advances and the hourly job removes only expired rows")`, () => {
  expect(millisFromIso("2026-01-01T00:00:00.000Z")).toBe(Date.UTC(2026, 0, 1));
  expect(millisFromIso("2024-02-29T12:00:00Z")).toBe(Date.UTC(2024, 1, 29, 12));
  expect(millisFromIso("2026-01-01T00:00:00+07:00")).toBe(Date.UTC(2025, 11, 31, 17));
  expect(millisFromIso("2026-01-01")).toBe(Date.UTC(2026, 0, 1));
  expect(isoFromMillis(millisFromIso("2026-01-01T00:00:00.000Z"))).toBe("2026-01-01T00:00:00.000Z");
  for (const iso of ["2026-02-30T00:00:00.000Z", "2026-02-29T00:00:00Z", "2026-04-31T00:00:00Z", "2026-01-01T24:00:00Z", "Jan 5 2027", "2026-13-01T00:00:00Z"]) {
    expect(Number.isNaN(millisFromIso(iso))).toBe(true);
  }
});
