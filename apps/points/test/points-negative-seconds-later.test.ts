import { describe, expect, it } from "vitest";
import { secondsLater } from "../src/quotaRecovery/hintTimes.ts";
describe("negative seconds later", () => {
  it("a negative wait does not move the retry earlier", () => {
    expect(secondsLater(1000, -5)).toBe(1000);
    expect(secondsLater(1000, Number.NaN)).toBe(1000);
    expect(secondsLater(1000, 2)).toBe(3000);
  });
});
