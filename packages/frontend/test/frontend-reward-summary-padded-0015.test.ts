// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { cardPolicy, securityBountyStatusAt } from "../src/kernels/rewardSummary.ts";

const project = {
  status: " Active ",
  listingTier: "featured",
  reward: { kind: " External-Prize-Share ", monthlyCapMinor: 0n },
  securityBounty: { rewardMode: " Bounty-Only ", status: " Open ", eligibility: "in-scope-security", amount: { grossMinor: 100n, decimals: 6 }, closesAt: "2999-01-01T00:00:00Z" },
} as never;

describe("reward summary recording spelling", () => {
  it("shows a padded reward summary the same as an ordinary one", () => {
    expect(cardPolicy(project)).toEqual({ reward: "ExternalPrizeShare", monthlyCapPositive: false, bounty: "BountyOnly", bountyOpen: true, active: true });
    expect(securityBountyStatusAt({ status: " Open ", closesAt: " 2020-01-01T00:00:00Z " } as never, Date.parse("2026-12-23T00:15:00Z"))).toBe("closed");
    expect(securityBountyStatusAt({ status: " Paused ", closesAt: null } as never)).toBe("paused");
  });

  it("still shows an ordinary reward summary as before", () => {
    expect(securityBountyStatusAt({ status: "open", closesAt: "2999-01-01T00:00:00Z" }, Date.parse("2026-12-23T00:15:00Z"))).toBe("open");
    expect(cardPolicy({ status: "paused", listingTier: "community", reward: { kind: "monthly-pool", monthlyCapMinor: 5n } } as never).active).toBe(false);
  });
});
