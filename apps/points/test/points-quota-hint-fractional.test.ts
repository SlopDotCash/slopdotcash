// spec/points/quotaRecovery.md, "Quota waits use the strictest safe observation from the drained pass"
import { describe, expect, it } from "vitest";
import { hintTime, latestSafeHint } from "../src/quotaRecovery/hintTimes.ts";

describe("quota hint time", () => {
  it("keeps a whole millisecond hint and refuses a fractional one", () => {
    expect(hintTime(1)).toBe(1);
    expect(hintTime(latestSafeHint)).toBe(latestSafeHint);
    expect(hintTime(1.5)).toBe(0);
    expect(hintTime(Number.NaN)).toBe(0);
    expect(hintTime(0)).toBe(0);
    expect(hintTime(latestSafeHint + 1)).toBe(0);
  });
});
