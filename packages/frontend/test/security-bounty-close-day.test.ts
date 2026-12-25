// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { securityBountyStatusAt } from "../src/kernels/rewardSummary.ts";

describe("security bounty close day", () => {
  const now = Date.parse("2026-12-26T00:00:00Z");

  it("a close time on a day that does not exist does not stay open", () => {
    expect(securityBountyStatusAt({ status: "open", closesAt: "2027-02-30T00:00:00Z" }, now)).toBe("closed");
    expect(securityBountyStatusAt({ status: "open", closesAt: "2027-02-29T00:00:00Z" }, now)).toBe("closed");
    expect(securityBountyStatusAt({ status: "open", closesAt: "2027-04-31T00:00:00Z" }, now)).toBe("closed");
    expect(securityBountyStatusAt({ status: "open", closesAt: "2027-13-01T00:00:00Z" }, now)).toBe("closed");
  });

  it("keeps real close times and other statuses as they were", () => {
    expect(securityBountyStatusAt({ status: "open", closesAt: "2028-02-29T00:00:00Z" }, now)).toBe("open");
    expect(securityBountyStatusAt({ status: "open", closesAt: "2027-01-01T00:00:00+07:00" }, now)).toBe("open");
    expect(securityBountyStatusAt({ status: "open", closesAt: "2026-12-01T00:00:00Z" }, now)).toBe("closed");
    expect(securityBountyStatusAt({ status: "open", closesAt: null }, now)).toBe("open");
    expect(securityBountyStatusAt({ status: "paused", closesAt: "2027-02-30T00:00:00Z" }, now)).toBe("paused");
  });
});
