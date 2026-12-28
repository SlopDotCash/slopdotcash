// spec/settlement/prizePots.md, "A draft outside any bound is refused with one fixed code"
import { describe, expect, it } from "vitest";
import { prizeDraftProblem, type PrizeDraftBounds } from "../src/screens/prizes/draftBounds.ts";

const nowSeconds = 1_800_000_000;
const valid: PrizeDraftBounds = {
  title: "Best fix",
  description: "A prize for the best fix this month.",
  amountMinor: 100_000_000n,
  decimals: 6,
  windowStart: nowSeconds,
  windowEnd: nowSeconds + 28 * 86_400,
  nowSeconds,
  ownWindow: true,
  payoutDays: 14,
  minPayoutDays: 14,
  excludedCount: 10,
};

describe("new prize draft bounds", () => {
  it("refuses a draft outside any bound before it is sent (spec/settlement/prizePots.md, \"A draft outside any bound is refused with one fixed code\")", () => {
    expect(prizeDraftProblem(valid)).toBeUndefined();
    expect(prizeDraftProblem({ ...valid, title: "ab" })).toContain("4 to 80");
    expect(prizeDraftProblem({ ...valid, title: "x".repeat(81) })).toContain("4 to 80");
    expect(prizeDraftProblem({ ...valid, description: "short" })).toContain("20 to 2,000");
    expect(prizeDraftProblem({ ...valid, amountMinor: 99_999_999n })).toContain("100 to 10,000,000");
    expect(prizeDraftProblem({ ...valid, amountMinor: 10_000_000_000_001n })).toContain("100 to 10,000,000");
    expect(prizeDraftProblem({ ...valid, amountMinor: 10_000_000_000_000n })).toBeUndefined();
    expect(prizeDraftProblem({ ...valid, windowStart: nowSeconds - 86_401 })).toContain("more than a day ago");
    expect(prizeDraftProblem({ ...valid, windowEnd: nowSeconds })).toContain("end after it starts");
    expect(prizeDraftProblem({ ...valid, windowEnd: nowSeconds + 367 * 86_400 })).toContain("366 days");
    expect(prizeDraftProblem({ ...valid, ownWindow: false, windowStart: nowSeconds - 30 * 86_400 })).toBeUndefined();
    expect(prizeDraftProblem({ ...valid, payoutDays: 0 })).toContain("14 to 90");
    expect(prizeDraftProblem({ ...valid, payoutDays: 91 })).toContain("14 to 90");
    expect(prizeDraftProblem({ ...valid, payoutDays: 14.5 })).toContain("14 to 90");
    expect(prizeDraftProblem({ ...valid, excludedCount: 11 })).toContain("at most 10");
  });
});
