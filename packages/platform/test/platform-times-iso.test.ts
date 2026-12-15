import { describe, expect, it } from "vitest";
import { isoFromMillis, millisFromIso } from "../src/times.ts";

describe("millisFromIso", () => {
  it("reads the ISO instants isoFromMillis and an offset write", () => {
    expect(millisFromIso("2026-01-02T03:04:05.006Z")).toBe(Date.UTC(2026, 0, 2, 3, 4, 5, 6));
    expect(millisFromIso("2026-01-02T03:04:05+02:30")).toBe(Date.UTC(2026, 0, 2, 0, 34, 5));
    expect(millisFromIso("2026-01-02")).toBe(Date.UTC(2026, 0, 2));
    expect(millisFromIso(isoFromMillis(1767225600123))).toBe(1767225600123);
  });

  it("refuses date-like text that names no ISO instant", () => {
    for (const text of [
      "01/02/2026",
      "2026-01-02 03:04:05Z",
      "2026-01-02T03:04:05",
      "2026-02-30T00:00:00Z",
      "2026-13-01T00:00:00Z",
      "2026-01-02T24:00:00Z",
      "2026-01-02T23:59:60Z",
      "2026-01-02T03:04:05+15:00",
      "not a date",
      "",
    ]) {
      expect(() => millisFromIso(text), text).toThrow(RangeError);
    }
  });
});
