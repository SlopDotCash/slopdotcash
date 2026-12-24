import { describe, expect, it } from "vitest";
import { cardPolicy, securityBountyStatusAt } from "../src/kernels/rewardSummary.ts";

describe("a card recorded in another spelling", () => {
  it("still reads its external prize, bounty and active state", () => {
    const project = {
      status: "Active",
      listingTier: "community",
      reward: { kind: "external_prize_share", monthlyCapMinor: 0n },
      securityBounty: {
        rewardMode: "Bounty_Only",
        status: "Open",
        eligibility: "in-scope-security",
        amount: { grossMinor: 100n, decimals: 6 },
      },
    } as never;
    expect(cardPolicy(project)).toEqual({
      reward: "ExternalPrizeShare",
      monthlyCapPositive: false,
      bounty: "BountyOnly",
      bountyOpen: true,
      active: true,
    });
  });
  it("still closes an Open program past its close and leaves ordinary spellings alone", () => {
    const at = Date.parse("2026-06-01T00:00:00Z");
    expect(securityBountyStatusAt({ status: "Open", closesAt: "2026-01-01T00:00:00Z" } as never, at)).toBe("closed");
    expect(securityBountyStatusAt({ status: "open", closesAt: "2027-01-01T00:00:00Z" }, at)).toBe("open");
    expect(securityBountyStatusAt({ status: "paused" }, at)).toBe("paused");
  });
});
