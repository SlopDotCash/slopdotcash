// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { securityBountyStatusAt } from "../src/kernels/rewardSummary.ts";

describe("securityBountyStatusAt", () => {
  const nowMs = Date.parse("2026-12-18T12:00:00.000Z");

  it("keeps an open bounty open before its closing time and closes it after", () => {
    expect(securityBountyStatusAt({ status: "open", closesAt: "2026-12-19T12:00:00.000Z" }, nowMs)).toBe("open");
    expect(securityBountyStatusAt({ status: "open", closesAt: "2026-12-17T12:00:00.000Z" }, nowMs)).toBe("closed");
    expect(securityBountyStatusAt({ status: "open", closesAt: null }, nowMs)).toBe("open");
    expect(securityBountyStatusAt({ status: "paused", closesAt: "not-a-date" }, nowMs)).toBe("paused");
  });

  it("does not keep an open bounty open when its closing time cannot be read", () => {
    expect(securityBountyStatusAt({ status: "open", closesAt: "not-a-date" }, nowMs)).toBe("closed");
    expect(securityBountyStatusAt({ status: "open", closesAt: "" }, nowMs)).toBe("closed");
  });
});
