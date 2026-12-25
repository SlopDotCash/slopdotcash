// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { securityBountyStatusAt } from "../src/kernels/rewardSummary.ts";

describe("security bounty close time", () => {
  const now = Date.parse("2026-12-25T00:00:00Z");

  it("an unparseable recorded close time does not stay open", () => {
    expect(securityBountyStatusAt({ status: "open", closesAt: "soon" }, now)).toBe("closed");
    expect(securityBountyStatusAt({ status: "open", closesAt: "" }, now)).toBe("closed");
  });

  it("keeps readable close times and other statuses as they were", () => {
    expect(securityBountyStatusAt({ status: "open", closesAt: "2027-01-01T00:00:00Z" }, now)).toBe("open");
    expect(securityBountyStatusAt({ status: "open", closesAt: "2026-12-01T00:00:00Z" }, now)).toBe("closed");
    expect(securityBountyStatusAt({ status: "open", closesAt: null }, now)).toBe("open");
    expect(securityBountyStatusAt({ status: "paused", closesAt: "soon" }, now)).toBe("paused");
  });
});
