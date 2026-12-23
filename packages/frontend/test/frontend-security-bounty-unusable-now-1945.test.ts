// spec/security/program.md, "Receipt terms come only from the open published revision"
import { describe, expect, it } from "vitest";
import { securityBountyStatusAt } from "../src/kernels/rewardSummary.ts";
describe("security bounty unusable clock reading", () => {
  const bounty = { status: "open", closesAt: "2999-01-01T00:00:00.000Z" } as const;
  it("does not close an open bounty on a non-finite reading", () => {
    expect(securityBountyStatusAt(bounty, Number.POSITIVE_INFINITY)).toBe("open");
    expect(securityBountyStatusAt(bounty, Number.NaN)).toBe("open");
    expect(securityBountyStatusAt(bounty, Number.NEGATIVE_INFINITY)).toBe("open");
  });
  it("still closes on a finite reading past the close and stays open before it", () => {
    const closesAtMs = Date.parse(bounty.closesAt);
    expect(securityBountyStatusAt(bounty, closesAtMs)).toBe("closed");
    expect(securityBountyStatusAt(bounty, closesAtMs - 1)).toBe("open");
    expect(securityBountyStatusAt({ status: "paused", closesAt: bounty.closesAt }, closesAtMs + 1)).toBe("paused");
  });
});
