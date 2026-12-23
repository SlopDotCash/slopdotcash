// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { projectRewardSummaries } from "../src/kernels/rewardSummary.ts";
const summariesOf = (advertisedAmountDisplay?: string) =>
  projectRewardSummaries({
    status: "active",
    listingTier: "featured",
    reward: { kind: "external-prize-share", monthlyCapMinor: 0n, externalOpportunity: advertisedAmountDisplay === undefined ? undefined : { advertisedAmountDisplay } },
  } as Parameters<typeof projectRewardSummaries>[0]);
describe("external prize advertised amount", () => {
  it("shows no amount for a blank advertised amount", () => {
    expect(summariesOf("   ")).toEqual([{ kind: "external-prize", amount: null }]);
    expect(summariesOf("")).toEqual([{ kind: "external-prize", amount: null }]);
    expect(summariesOf(" $5,000 ")).toEqual([{ kind: "external-prize", amount: "$5,000" }]);
  });
  it("still shows an ordinary advertised amount as before", () => {
    expect(summariesOf("$5,000")).toEqual([{ kind: "external-prize", amount: "$5,000" }]);
    expect(summariesOf()).toEqual([{ kind: "external-prize", amount: null }]);
  });
});
