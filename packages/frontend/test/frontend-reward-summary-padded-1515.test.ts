// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { cardPolicy, securityBountyStatusAt } from "../src/kernels/rewardSummary.ts";

const now = Date.parse("2026-12-22T00:00:00Z");
const project = (pad: (value: string) => string) => ({
  status: pad("active"),
  listingTier: pad("featured"),
  reward: { kind: pad("external-prize-share"), monthlyCapMinor: 100n },
  securityBounty: {
    rewardMode: pad("bounty-only"), status: pad("open"), eligibility: pad("in-scope-security"),
    amount: { grossMinor: 100n, decimals: 6 }, closesAt: pad("2027-01-01T00:00:00Z"),
  },
}) as never;
const padded = (value: string) => ` ${value} `;
const plain = (value: string) => value;

describe("reward summary recording spelling", () => {
  it("closes a padded open bounty after its closing time", () => {
    expect(securityBountyStatusAt({ status: " Open ", closesAt: " 2026-12-01T00:00:00Z " } as never, now)).toBe("closed");
    expect(securityBountyStatusAt({ status: "open", closesAt: "2026-12-01T00:00:00Z" }, now)).toBe("closed");
    expect(securityBountyStatusAt({ status: " Open ", closesAt: "   " } as never, now)).toBe("open");
    expect(securityBountyStatusAt({ status: " Paused ", closesAt: null } as never, now)).toBe("paused");
    expect(securityBountyStatusAt({ status: " Weird ", closesAt: null } as never, now)).toBe("Weird");
  });

  it("cards a padded project the same as an ordinary one", () => {
    expect(cardPolicy(project(padded))).toEqual(cardPolicy(project(plain)));
    expect(cardPolicy(project(plain))).toEqual({
      reward: "ExternalPrizeShare", monthlyCapPositive: true, bounty: "BountyOnly", bountyOpen: true, active: true,
    });
  });
});
