// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { cardPolicy, projectRewardSummaries, securityBountyStatusAt } from "../src/kernels/rewardSummary.ts";

const project = (overrides: Record<string, unknown>) =>
  ({
    status: "active",
    listingTier: "featured",
    reward: { kind: "monthly-pool", monthlyCapMinor: 1_000_000n },
    rewardAsset: { kind: "stablecoin", network: "base", address: "0xabc", symbol: "USDC", decimals: 6 },
    securityBounty: {
      rewardMode: "separate",
      status: "open",
      eligibility: "in-scope-security",
      amount: { grossMinor: 5_000_000n, decimals: 6 },
      closesAt: "2999-01-01T00:00:00.000Z",
    },
    ...overrides,
  }) as never;

describe("reward summary recording spelling", () => {
  it("shows a padded reward summary the same as an ordinary one", () => {
    const padded = project({
      status: " Active ",
      reward: { kind: " Monthly-Pool ", monthlyCapMinor: 1_000_000n },
      rewardAsset: { kind: " Stablecoin ", network: "base", address: "0xabc", symbol: "USDC", decimals: 6 },
      securityBounty: {
        rewardMode: " Separate ",
        status: " Open ",
        eligibility: " In-Scope-Security ",
        amount: { grossMinor: 5_000_000n, decimals: 6 },
        closesAt: " 2999-01-01T00:00:00.000Z ",
      },
    });
    expect(cardPolicy(padded)).toEqual(cardPolicy(project({})));
    expect(projectRewardSummaries(padded)).toEqual(projectRewardSummaries(project({})));
    expect(projectRewardSummaries(project({})).some((summary) => summary.kind === "security-bounty")).toBe(true);
  });

  it("still closes a padded bounty whose close has passed", () => {
    const nowMs = Date.UTC(2026, 11, 22);
    expect(securityBountyStatusAt({ status: " Open ", closesAt: " 2026-12-21T00:00:00.000Z " } as never, nowMs)).toBe("closed");
    expect(securityBountyStatusAt({ status: " Paused ", closesAt: null } as never, nowMs)).toBe("paused");
  });
});
