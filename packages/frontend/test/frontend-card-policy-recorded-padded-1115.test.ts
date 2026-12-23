// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { cardPolicy, type CardProject } from "../src/kernels/rewardSummary.ts";
const policyOf = (status: string, kind: string, rewardMode: string, bountyStatus: string) =>
  cardPolicy({
    status,
    listingTier: "featured",
    reward: { kind, monthlyCapMinor: 100n },
    securityBounty: {
      rewardMode,
      status: bountyStatus,
      eligibility: "in-scope-security",
      amount: { grossMinor: 1_000_000n, decimals: 6 },
      closesAt: null,
    },
  } as unknown as CardProject);
describe("card policy recording spelling", () => {
  it("reads a padded card the same as an ordinary one", () => {
    expect(policyOf(" Active ", " External_Prize_Share ", " Bounty Only ", " Open ")).toEqual(
      policyOf("active", "external-prize-share", "bounty-only", "open"),
    );
    expect(policyOf(" Active ", " External_Prize_Share ", " Bounty Only ", " Open ")).toEqual({
      reward: "ExternalPrizeShare",
      monthlyCapPositive: true,
      bounty: "BountyOnly",
      bountyOpen: true,
      active: true,
    });
  });
  it("still reads an ordinary card as before", () => {
    expect(policyOf("paused", "monthly-pool", "separate", "closed")).toEqual({
      reward: "MonthlyPoolReward",
      monthlyCapPositive: true,
      bounty: "SeparateBounty",
      bountyOpen: false,
      active: false,
    });
    expect(policyOf(" Paused ", " Monthly_Pool ", " Separate ", " Closed ")).toEqual(
      policyOf("paused", "monthly-pool", "separate", "closed"),
    );
  });
});
