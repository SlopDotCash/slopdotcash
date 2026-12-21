import { describe, expect, it } from "vitest";
import { hintTime } from "../src/quotaRecovery/hintTimes.ts";

describe("hint times", () => {
  it("keeps only whole millisecond hints", () => {
    expect(hintTime(1000)).toBe(1000);
    expect(hintTime(1.5)).toBe(0);
    expect(hintTime(0)).toBe(0);
    expect(hintTime(-5)).toBe(0);
    expect(hintTime(Number.NaN)).toBe(0);
  });
});
