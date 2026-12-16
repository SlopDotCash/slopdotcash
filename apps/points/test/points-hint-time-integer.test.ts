// spec/points/quotaRecovery.md, "Quota waits use the strictest safe observation from the drained pass"
import { describe, expect, test } from "vitest";
import { hintTime, latestSafeHint } from "../src/quotaRecovery/hintTimes.ts";

describe("hintTime", () => {
  test("a fractional hint is not a hint time", () => {
    expect(hintTime(1.5)).toBe(0);
    expect(hintTime(0.5)).toBe(0);
    expect(hintTime(1_700_000_000_000.5)).toBe(0);
  });

  test("keeps a whole hint inside the safe bound", () => {
    expect(hintTime(1)).toBe(1);
    expect(hintTime(1_700_000_000_000)).toBe(1_700_000_000_000);
    expect(hintTime(latestSafeHint)).toBe(latestSafeHint);
  });

  test("still refuses a hint outside the safe bound", () => {
    expect(hintTime(0)).toBe(0);
    expect(hintTime(-1)).toBe(0);
    expect(hintTime(latestSafeHint + 1)).toBe(0);
    expect(hintTime(Number.NaN)).toBe(0);
    expect(hintTime(Number.POSITIVE_INFINITY)).toBe(0);
  });
});
