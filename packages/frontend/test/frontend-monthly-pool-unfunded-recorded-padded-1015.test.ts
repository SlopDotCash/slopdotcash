// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { monthlyPoolLabel, monthlyPoolUnfunded, type PoolCommitment } from "../src/kernels/assetText.ts";
const poolOf = (fundingState: string, committedMinor = 5_000_000n): PoolCommitment => ({
  committedMinor,
  fundingState: fundingState as PoolCommitment["fundingState"],
  monthlyCapDisplay: "$10,000",
});
describe("monthly pool funding recording spelling", () => {
  it("reads a padded funding state the same as an ordinary one", () => {
    expect(monthlyPoolUnfunded(poolOf(" Committed "))).toBe(monthlyPoolUnfunded(poolOf("committed")));
    expect(monthlyPoolUnfunded(poolOf(" Committed "))).toBe(false);
    expect(monthlyPoolUnfunded(poolOf(" PLEDGED "))).toBe(true);
    expect(monthlyPoolLabel(poolOf(" Committed "))).toBe(monthlyPoolLabel(poolOf("committed")));
    expect(monthlyPoolLabel(poolOf(" Committed "))).toBe("$5 funded \u00b7 $10,000 monthly");
  });
  it("still reads an ordinary funding state as before", () => {
    expect(monthlyPoolUnfunded(poolOf("committed"))).toBe(false);
    expect(monthlyPoolUnfunded(poolOf("pledged"))).toBe(true);
    expect(monthlyPoolUnfunded(poolOf(" Committed ", 0n))).toBe(true);
    expect(monthlyPoolLabel(poolOf("pledged"))).toBe("$10,000 monthly \u00b7 not funded");
  });
});
