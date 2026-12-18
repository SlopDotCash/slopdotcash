// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { securityBountyStatusAt } from "../src/kernels/rewardSummary.ts";

const nowMs = Date.parse("2026-12-18T00:00:00.000Z");

describe("security bounty status at a close date", () => {
  it("does not present a bounty with an unreadable close date as open", () => {
    expect(securityBountyStatusAt({ status: "open", closesAt: "not-a-date" }, nowMs)).toBe("closed");
    expect(securityBountyStatusAt({ status: "open", closesAt: "" }, nowMs)).toBe("closed");
  });

  it("keeps a bounty open before its close date and closed at or after it", () => {
    expect(securityBountyStatusAt({ status: "open", closesAt: "2027-01-01T00:00:00.000Z" }, nowMs)).toBe("open");
    expect(securityBountyStatusAt({ status: "open", closesAt: "2026-12-18T00:00:00.000Z" }, nowMs)).toBe("closed");
    expect(securityBountyStatusAt({ status: "open", closesAt: null }, nowMs)).toBe("open");
    expect(securityBountyStatusAt({ status: "paused", closesAt: "not-a-date" }, nowMs)).toBe("paused");
  });
});
