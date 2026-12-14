// spec/points/quotaRecovery.md, "Quota waits use the strictest safe observation from the drained pass"
import { describe, expect, it } from "vitest";
import { hintTime, secondsLater } from "../src/quotaRecovery/hintTimes.ts";

describe("quota hint times", () => {
  it("refuses a hint naming no whole instant", () => {
    expect(hintTime(1.5)).toBe(0);
    expect(hintTime(Number.NaN)).toBe(0);
    expect(hintTime(Number.POSITIVE_INFINITY)).toBe(0);
    expect(hintTime(1500)).toBe(1500);
    expect(secondsLater(1000, Number.NaN)).toBe(0);
    expect(secondsLater(1000, Number.POSITIVE_INFINITY)).toBe(0);
    expect(secondsLater(1000, -5)).toBe(0);
    expect(secondsLater(Number.NaN, 5)).toBe(0);
    expect(secondsLater(1000, 5)).toBe(6000);
  });
});
