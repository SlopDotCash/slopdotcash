// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { cardPolicy } from "../src/kernels/rewardSummary.ts";
const projectOf = (status: string, kind: string, rewardMode?: string) =>
  ({
    status,
    listingTier: "community",
    reward: { kind, monthlyCapMinor: 250_000_000n },
    ...(rewardMode === undefined
      ? {}
      : { securityBounty: { rewardMode, status: "open", eligibility: "critical-loss-of-funds", amount: { grossMinor: 10_000_000_000n, decimals: 6 } } }),
  }) as unknown as Parameters<typeof cardPolicy>[0];
describe("card policy recording spelling", () => {
  it("reads a padded project the same as an ordinary one", () => {
    expect(cardPolicy(projectOf(" Active ", " Monthly Pool ", " Bounty Only "))).toEqual({
      reward: "MonthlyPoolReward", monthlyCapPositive: true, bounty: "BountyOnly", bountyOpen: true, active: true,
    });
    expect(cardPolicy(projectOf("ACTIVE", "External Prize Share", "Separate"))).toEqual({
      reward: "ExternalPrizeShare", monthlyCapPositive: true, bounty: "SeparateBounty", bountyOpen: true, active: true,
    });
  });
  it("still reads an ordinary project as before", () => {
    expect(cardPolicy(projectOf("active", "monthly-pool", "bounty-only"))).toEqual({
      reward: "MonthlyPoolReward", monthlyCapPositive: true, bounty: "BountyOnly", bountyOpen: true, active: true,
    });
    expect(cardPolicy(projectOf("paused", "monthly-pool"))).toEqual({
      reward: "MonthlyPoolReward", monthlyCapPositive: true, bounty: "NoBounty", bountyOpen: false, active: false,
    });
  });
});
