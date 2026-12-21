// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { securityBountyStatusAt } from "../src/kernels/rewardSummary.ts";

const nowMs = Date.parse("2026-12-22T00:00:00.000Z");

describe("security bounty status spelling", () => {
  it("closes a capitalised open bounty once its close time passes", () => {
    expect(securityBountyStatusAt({ status: " Open " as never, closesAt: "2026-12-21T00:00:00.000Z" }, nowMs)).toBe("closed");
    expect(securityBountyStatusAt({ status: "OPEN" as never, closesAt: "2026-12-23T00:00:00.000Z" }, nowMs)).toBe("open");
  });

  it("still reads ordinary and other statuses as before", () => {
    expect(securityBountyStatusAt({ status: "open", closesAt: "2026-12-23T00:00:00.000Z" }, nowMs)).toBe("open");
    expect(securityBountyStatusAt({ status: "PAUSED" as never, closesAt: null }, nowMs)).toBe("paused");
    expect(securityBountyStatusAt({ status: "closed", closesAt: null }, nowMs)).toBe("closed");
  });
});
