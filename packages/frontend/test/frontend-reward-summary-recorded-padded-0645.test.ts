// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { projectRewardSummaries, securityBountyAmountLabel, securityBountyStatusAt } from "../src/kernels/rewardSummary.ts";

const project = (pad: boolean) => {
  const wrap = (value: string) => (pad ? ` ${value} ` : value);
  return {
    status: wrap("active"),
    listingTier: "featured",
    reward: { kind: wrap("monthly-pool"), monthlyCapMinor: 1000000n },
    rewardAsset: { kind: wrap("stablecoin"), network: wrap("base"), address: wrap("0xabc"), symbol: wrap("USDC"), decimals: 6 },
    securityBounty: {
      rewardMode: wrap("separate"),
      status: wrap("open"),
      eligibility: wrap("in-scope-security"),
      amount: { grossMinor: 2000000n, decimals: 6, asset: { kind: wrap("stablecoin"), symbol: wrap("USDC") } },
      closesAt: wrap("2999-01-01T00:00:00.000Z"),
    },
  } as never;
};

describe("reward summary recording spelling", () => {
  it("names a padded reward summary the same as an ordinary one", () => {
    expect(projectRewardSummaries(project(true))).toEqual(projectRewardSummaries(project(false)));
    expect(securityBountyStatusAt({ status: " Open " as never, closesAt: " 2020-01-01T00:00:00.000Z " }, Date.parse("2026-01-01T00:00:00.000Z"))).toBe("closed");
    expect(securityBountyAmountLabel({ amount: { grossMinor: 1000000n, decimals: 6, asset: { kind: " Stablecoin " as never, symbol: " USDC " } } })).toBe("1 USDC");
  });

  it("still names an ordinary reward summary as before", () => {
    expect(securityBountyStatusAt({ status: "open", closesAt: null })).toBe("open");
    expect(securityBountyStatusAt({ status: "paused", closesAt: "2020-01-01T00:00:00.000Z" })).toBe("paused");
    expect(securityBountyAmountLabel({ amount: { grossMinor: 1000000n, decimals: 6 } })).toBe("$1");
  });
});
