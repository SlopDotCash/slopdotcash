// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { securityBountyStatusAt } from "../src/kernels/rewardSummary.ts";

describe("securityBountyStatusAt unreadable close date", () => {
  const nowMs = Date.parse("2026-12-15T00:00:00.000Z");

  it("does not show an open bounty whose close date cannot be read", () => {
    expect(securityBountyStatusAt({ status: "open", closesAt: "not-a-date" }, nowMs)).toBe("closed");
    expect(securityBountyStatusAt({ status: "open", closesAt: "" }, nowMs)).toBe("closed");
  });

  it("keeps readable close dates and other statuses as before", () => {
    expect(securityBountyStatusAt({ status: "open", closesAt: "2027-01-01T00:00:00.000Z" }, nowMs)).toBe("open");
    expect(securityBountyStatusAt({ status: "open", closesAt: "2026-12-01T00:00:00.000Z" }, nowMs)).toBe("closed");
    expect(securityBountyStatusAt({ status: "open", closesAt: null }, nowMs)).toBe("open");
    expect(securityBountyStatusAt({ status: "paused", closesAt: "not-a-date" }, nowMs)).toBe("paused");
  });
});
