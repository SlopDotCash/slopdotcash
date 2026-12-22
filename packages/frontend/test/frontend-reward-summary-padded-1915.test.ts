// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { cardPolicy, securityBountyStatusAt } from "../src/kernels/rewardSummary.ts";

const project = (padded: boolean) => ({
  status: padded ? " Active " : "active",
  listingTier: "community",
  reward: { kind: padded ? " External-Prize-Share " : "external-prize-share", monthlyCapMinor: 5n },
  securityBounty: {
    rewardMode: padded ? " Bounty-Only " : "bounty-only",
    status: padded ? " Open " : "open",
    eligibility: "in-scope-security",
    amount: { grossMinor: 5n, decimals: 6 },
  },
});

describe("reward summary recording spelling", () => {
  it("reads a padded bounty status the same as an ordinary one", () => {
    const nowMs = Date.parse("2026-12-22T12:00:00Z");
    expect(securityBountyStatusAt({ status: " Open ", closesAt: " 2026-12-21T12:00:00Z " } as never, nowMs)).toBe("closed");
    expect(securityBountyStatusAt({ status: " Open ", closesAt: " 2026-12-23T12:00:00Z " } as never, nowMs)).toBe("open");
    expect(securityBountyStatusAt({ status: " Paused " } as never, nowMs)).toBe("paused");
  });

  it("reads a padded card policy the same as an ordinary one", () => {
    expect(cardPolicy(project(true) as never)).toEqual(cardPolicy(project(false) as never));
    const policy = cardPolicy(project(false) as never);
    expect(policy.active).toBe(true);
    expect(policy.bountyOpen).toBe(true);
    expect(cardPolicy({ ...project(true), status: " Paused " } as never).active).toBe(false);
  });
});
