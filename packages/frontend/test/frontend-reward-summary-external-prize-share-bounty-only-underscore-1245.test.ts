import { describe, expect, it } from "vitest";
import { cardPolicy, securityBountyStatusAt } from "../src/kernels/rewardSummary.ts";

const project = (kind: string, rewardMode: string, status: string, bountyStatus: string) =>
  ({
    status,
    listingTier: "featured",
    reward: { kind, monthlyCapMinor: 100n },
    securityBounty: { rewardMode, status: bountyStatus, eligibility: "in-scope-security", amount: { grossMinor: 100n, decimals: 6 } },
  }) as never;
const nowMs = Date.parse("2026-12-24T00:00:00.000Z");

describe("a project card recorded in another spelling", () => {
  it("still reads its card policy", () => {
    expect(cardPolicy(project("external_prize_share", "bounty_only", "Active", "Open"))).toEqual(
      cardPolicy(project("external-prize-share", "bounty-only", "active", "open")),
    );
    expect(cardPolicy(project("monthly_pool", "separate", "active", "open")).reward).toBe("MonthlyPoolReward");
  });
  it("still closes an open bounty after its deadline", () => {
    expect(securityBountyStatusAt({ status: "Open", closesAt: "2026-12-01T00:00:00.000Z" } as never, nowMs)).toBe("closed");
    expect(securityBountyStatusAt({ status: "Open", closesAt: "2027-01-01T00:00:00.000Z" } as never, nowMs)).toBe("open");
    expect(securityBountyStatusAt({ status: "pending_approval" } as never, nowMs)).toBe("pending-approval");
  });
});
