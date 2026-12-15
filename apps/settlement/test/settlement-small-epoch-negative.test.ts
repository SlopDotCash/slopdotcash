// spec/settlement/referralWatch.md, "every finalized distributor event is canonical and covered once"
import { describe, expect, it } from "vitest";
import { smallEpoch } from "../src/referrals/watchChecks.ts";
describe("small epoch negative", () => {
  it("a negative epoch reads as the unreadable sentinel", () => {
    expect(smallEpoch(-5n)).toBe(-1);
    expect(smallEpoch(-1n)).toBe(-1);
  });
  it("a small epoch still reads as itself", () => {
    expect(smallEpoch(0n)).toBe(0);
    expect(smallEpoch(5n)).toBe(5);
    expect(smallEpoch(BigInt(Number.MAX_SAFE_INTEGER) + 1n)).toBe(-1);
  });
});
