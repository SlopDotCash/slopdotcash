// spec/settlement/referralWatch.md, "Each posted root equals its file's tree, every void is covered and every finalized distributor event is canonical and covered once"
import { describe, expect, it } from "vitest";
import { smallEpoch } from "../src/referrals/watchChecks.ts";

describe("settlement referral epoch number", () => {
  it("a negative epoch is not an epoch number", () => {
    expect(smallEpoch(0n)).toBe(0);
    expect(smallEpoch(7n)).toBe(7);
    expect(smallEpoch(-1n)).toBe(-1);
    expect(smallEpoch(-5n)).toBe(-1);
    expect(smallEpoch(BigInt(Number.MAX_SAFE_INTEGER) + 1n)).toBe(-1);
  });
});
