import { describe, expect, it } from "vitest";
import { dayNumber, dayOfIso } from "../src/backup/days.ts";

describe("backup dayOfIso", () => {
  it("accepts canonical UTC instants", () => {
    expect(dayOfIso("2026-03-01T00:00:00.000Z")).toBe(dayNumber("2026-03-01"));
    expect(dayOfIso("2026-03-01T12:34:56Z")).toBe(dayNumber("2026-03-01"));
    expect(dayOfIso("2024-02-29T23:59:59.999Z")).toBe(dayNumber("2024-02-29"));
  });

  it("refuses impossible or non-canonical instants instead of rolling over", () => {
    for (const bad of [
      "2026-02-30T00:00:00.000Z",
      "2026-03-01T24:00:00Z",
      "2026-03-01T00:00:00+01:00",
      "Mar 1 2026",
      "2026-03-01",
    ]) {
      expect(dayOfIso(bad)).toBeUndefined();
    }
  });
});
