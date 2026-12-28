// spec/security/program.md, "Receipt terms come only from the open published revision"
import { describe, expect, it } from "vitest";
import { securityBountyStatusAt } from "../src/kernels/rewardSummary.ts";

describe("security bounty close day", () => {
  it("closes on an ordinary past close and on leap day", () => {
    const now = Date.parse("2027-03-03T00:00:00.000Z");
    expect(securityBountyStatusAt({ status: "open", closesAt: "2026-12-01T00:00:00.000Z" }, now)).toBe("closed");
    expect(securityBountyStatusAt({ status: "open", closesAt: "2024-02-29T00:00:00.000Z" }, now)).toBe("closed");
  });

  it("leaves a future close open", () => {
    const now = Date.parse("2027-03-03T00:00:00.000Z");
    expect(securityBountyStatusAt({ status: "open", closesAt: "2027-04-01T00:00:00.000Z" }, now)).toBe("open");
  });

  it("does not close a bounty whose close time falls on a day that does not exist", () => {
    const now = Date.parse("2027-03-03T00:00:00.000Z");
    for (const closesAt of ["2027-02-30T00:00:00.000Z", "2027-04-31T12:00:00.000Z", "2027-02-29T00:00:00.000Z"]) {
      expect(securityBountyStatusAt({ status: "open", closesAt }, now)).toBe("open");
    }
    expect(securityBountyStatusAt({ status: "open", closesAt: "not-a-date" }, now)).toBe("open");
  });
});
