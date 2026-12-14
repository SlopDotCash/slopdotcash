// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { securityBountyStatusAt } from "../src/kernels/rewardSummary.ts";

describe("security bounty status", () => {
  it("does not keep a bounty open when the current time is not finite", () => {
    const bounty = { status: "open", closesAt: "2026-12-20T00:00:00.000Z" } as const;
    expect(securityBountyStatusAt(bounty, Number.NaN)).toBe("closed");
    expect(securityBountyStatusAt(bounty, Number.POSITIVE_INFINITY)).toBe("closed");
    expect(securityBountyStatusAt(bounty, Date.parse("2026-12-19T00:00:00.000Z"))).toBe("open");
    expect(securityBountyStatusAt(bounty, Date.parse("2026-12-21T00:00:00.000Z"))).toBe("closed");
  });
});
