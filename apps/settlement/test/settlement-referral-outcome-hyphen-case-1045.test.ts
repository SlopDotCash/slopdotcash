// spec/settlement/referralAccrual.md, "A complete immutable source snapshot is filed in ordinal-month order"
import { describe, expect, it } from "vitest";
import { countsTowardTotals, modelOutcome } from "../src/referrals/judge.ts";

describe("stored referral outcome reading", () => {
  it("reads an outcome recorded with hyphens, capitals, or padding", () => {
    expect(modelOutcome(" Project-Cap " as never)).toBe("ProjectCap");
    expect(modelOutcome("ACCRUED" as never)).toBe("Accrued");
    expect(countsTowardTotals(" pool-cap " as never)).toBe(true);
    expect(countsTowardTotals("held")).toBe(false);
    expect(modelOutcome("asset_not_eligible")).toBe("AssetNotEligible");
  });
});
