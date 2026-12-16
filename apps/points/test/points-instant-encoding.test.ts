// spec/points/periods.md, "An instant is a UTC month and day, and a period is the month of occurrence"
import { describe, expect, it } from "vitest";
import { isInstant } from "../src/kernels/records/instants.ts";

describe("points instant encoding", () => {
  it("accepts whole month-and-day encodings inside the calendar", () => {
    expect(isInstant(0)).toBe(true);
    expect(isInstant(2432000)).toBe(true);
    expect(isInstant(2432029)).toBe(true);
    expect(isInstant(11999930)).toBe(true);
  });

  it("rejects fractional encodings and days the month lacks", () => {
    expect(isInstant(2432000.5)).toBe(false);
    expect(isInstant(2432029.5)).toBe(false);
    expect(isInstant(2432030)).toBe(false);
    expect(isInstant(11999931)).toBe(false);
    expect(isInstant(-1)).toBe(false);
    expect(isInstant(Number.NaN)).toBe(false);
    expect(isInstant(Number.POSITIVE_INFINITY)).toBe(false);
  });
});
