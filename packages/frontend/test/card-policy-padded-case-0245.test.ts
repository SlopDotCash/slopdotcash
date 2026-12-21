// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { cardPolicy } from "../src/kernels/rewardSummary.ts";

const project = (pad: boolean) =>
  ({
    status: pad ? " Active " : "active",
    listingTier: "featured",
    reward: { kind: pad ? " Monthly-Pool " : "monthly-pool", monthlyCapMinor: 100n },
    securityBounty: {
      rewardMode: pad ? " Bounty-Only " : "bounty-only",
      status: pad ? " Open " : "open",
      eligibility: "in-scope-security",
      amount: { grossMinor: 100n, decimals: 6 },
      closesAt: null,
    },
  }) as never;

describe("project card policy spelling", () => {
  it("reads a padded card the same as an ordinary one", () => {
    expect(cardPolicy(project(true))).toEqual(cardPolicy(project(false)));
    expect(cardPolicy(project(false))).toMatchObject({ active: true, bounty: "BountyOnly", bountyOpen: true });
  });

  it("still names no bounty for an unrecognised mode and reads an external prize in capitals", () => {
    const unknown = { status: "paused", listingTier: "featured", reward: { kind: " EXTERNAL-PRIZE-SHARE ", monthlyCapMinor: 0n }, securityBounty: { rewardMode: "mystery", status: "open", eligibility: "in-scope-security", amount: { grossMinor: 1n, decimals: 6 }, closesAt: null } } as never;
    expect(cardPolicy(unknown)).toMatchObject({ active: false, reward: "ExternalPrizeShare", bounty: "NoBounty", bountyOpen: false });
  });
});
