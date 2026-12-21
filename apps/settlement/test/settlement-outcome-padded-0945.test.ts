// spec/settlement/referralAccrual.md, "A complete immutable source snapshot is filed in ordinal-month order"
import { describe, expect, it } from "vitest";
import { countsTowardTotals, modelOutcome, rowConsistent, type StoredOutcome } from "../src/referrals/judge.ts";

describe("stored outcome reading", () => {
  it("reads a padded stored outcome as its outcome", () => {
    expect(modelOutcome(" held " as StoredOutcome)).toBe("Held");
    expect(countsTowardTotals(" accrued " as StoredOutcome)).toBe(true);
    expect(countsTowardTotals(" held " as StoredOutcome)).toBe(false);
    expect(rowConsistent(" accrued " as StoredOutcome, 5n, 5n)).toBe(true);
    expect(rowConsistent(" held " as StoredOutcome, 5n, 0n)).toBe(false);
  });
});
