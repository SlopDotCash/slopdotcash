import { describe, expect, it } from "vitest";
import { cardPolicy } from "../src/kernels/rewardSummary.ts";

const project = (kind: string, rewardMode: string) =>
  ({
    status: "active",
    listingTier: "featured",
    reward: { kind, monthlyCapMinor: 0n },
    securityBounty: {
      rewardMode,
      status: "open",
      eligibility: "in-scope-security",
      amount: { grossMinor: 100n, decimals: 6 },
    },
  }) as never;

describe("a reward kind or bounty mode recorded with underscores", () => {
  it("still reads its card policy", () => {
    const underscored = cardPolicy(project("external_prize_share", "bounty_only"));
    expect(underscored.reward).toBe("ExternalPrizeShare");
    expect(underscored.bounty).toBe("BountyOnly");
    expect(underscored.bountyOpen).toBe(true);
    expect(underscored.active).toBe(true);
    const ordinary = cardPolicy(project("monthly-pool", "separate"));
    expect(ordinary.reward).toBe("MonthlyPoolReward");
    expect(ordinary.bounty).toBe("SeparateBounty");
  });
});
