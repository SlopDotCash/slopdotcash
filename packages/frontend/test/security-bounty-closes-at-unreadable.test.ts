// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { securityBountyStatusAt } from "../src/kernels/rewardSummary.ts";

describe("security bounty status at its close", () => {
  it(`an open bounty whose closesAt cannot be read is not shown open (spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards")`, () => {
    const nowMs = Date.parse("2026-12-18T00:45:00.000Z");
    expect(securityBountyStatusAt({ status: "open", closesAt: "not-a-date" }, nowMs)).toBe("closed");
    expect(securityBountyStatusAt({ status: "open", closesAt: "2027-02-30T00:00:00.000Z" }, nowMs)).toBe("closed");
    expect(securityBountyStatusAt({ status: "open", closesAt: "2027-03-31T23:59:00.000Z" }, nowMs)).toBe("open");
    expect(securityBountyStatusAt({ status: "open", closesAt: "2000-01-01T00:00:00.000Z" }, nowMs)).toBe("closed");
    expect(securityBountyStatusAt({ status: "open", closesAt: null }, nowMs)).toBe("open");
    expect(securityBountyStatusAt({ status: "paused", closesAt: "not-a-date" }, nowMs)).toBe("paused");
  });
});
