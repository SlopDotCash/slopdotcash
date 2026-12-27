// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { securityBountyStatusAt, type SecurityBounty } from "../src/kernels/rewardSummary.ts";

const open = (closesAt: string): Pick<SecurityBounty, "status" | "closesAt"> => ({ status: "open", closesAt });

describe("securityBountyStatusAt close day", () => {
  const now = Date.parse("2026-12-31T00:00:00.000Z");

  it("does not close on a close time whose calendar day does not exist", () => {
    expect(securityBountyStatusAt(open("2027-02-30T00:00:00.000Z"), Date.parse("2027-03-10T00:00:00.000Z"))).toBe("open");
    expect(securityBountyStatusAt(open("2027-04-31T00:00:00.000Z"), Date.parse("2027-05-10T00:00:00.000Z"))).toBe("open");
    expect(securityBountyStatusAt(open("2027-02-29T00:00:00.000Z"), Date.parse("2027-03-10T00:00:00.000Z"))).toBe("open");
  });

  it("still closes on an ordinary past close and on leap day 2024-02-29", () => {
    expect(securityBountyStatusAt(open("2026-12-01T00:00:00.000Z"), now)).toBe("closed");
    expect(securityBountyStatusAt(open("2024-02-29T00:00:00.000Z"), now)).toBe("closed");
  });

  it("leaves a future close open", () => {
    expect(securityBountyStatusAt(open("2027-06-01T00:00:00.000Z"), now)).toBe("open");
  });
});
