// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { securityBountyStatusAt } from "../src/kernels/rewardSummary.ts";
const closesAtMs = Date.parse("2026-12-20T00:00:00.000Z");
describe("open bounty close time recorded padded", () => {
  it("still closes on time", () => {
    const bounty = { status: "open", closesAt: " 2026-12-20T00:00:00.000Z " } as const;
    expect(securityBountyStatusAt(bounty, closesAtMs)).toBe("closed");
    expect(securityBountyStatusAt(bounty, closesAtMs + 1)).toBe("closed");
    expect(securityBountyStatusAt(bounty, closesAtMs - 1)).toBe("open");
    expect(securityBountyStatusAt({ status: "open", closesAt: "\t2026-12-20T00:00:00.000Z\n" }, closesAtMs)).toBe("closed");
  });
  it("still leaves a paused, unreadable or absent close and reads an ordinary one as before", () => {
    expect(securityBountyStatusAt({ status: "open", closesAt: "2026-12-20T00:00:00.000Z" }, closesAtMs)).toBe("closed");
    expect(securityBountyStatusAt({ status: "paused", closesAt: " 2026-12-20T00:00:00.000Z " }, closesAtMs + 1)).toBe("paused");
    expect(securityBountyStatusAt({ status: "open", closesAt: " soon " }, closesAtMs)).toBe("open");
    expect(securityBountyStatusAt({ status: "open", closesAt: null }, closesAtMs)).toBe("open");
    expect(securityBountyStatusAt({ status: "open" }, closesAtMs)).toBe("open");
  });
});
