// spec/settlement/referralAccrual.md, "Filed records, first-use wallet pins and exact roots commit atomically"
import { describe, expect, it } from "vitest";
import { countsTowardTotals, modelOutcome, storedOutcome } from "../src/referrals/judge.ts";

describe("referral accrual outcomes", () => {
  it("holds an unknown outcome instead of naming it ineligible", () => {
    expect(storedOutcome("Unknown" as never)).toBe("held");
    expect(modelOutcome("unknown" as never)).toBe("Held");
    expect(countsTowardTotals(storedOutcome("Unknown" as never))).toBe(false);
    expect(storedOutcome("AssetNotEligible")).toBe("asset_not_eligible");
    expect(modelOutcome("asset_not_eligible")).toBe("AssetNotEligible");
  });
});
