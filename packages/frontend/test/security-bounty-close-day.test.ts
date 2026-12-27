// spec/security/program.md, "Receipt terms come only from the open published revision"
import { describe, expect, it } from "vitest";
import { securityBountyStatusAt } from "../src/kernels/rewardSummary.ts";

const nowMs = Date.parse("2027-06-01T00:00:00.000Z");

describe("security bounty close day", () => {
  it("closes after a close time on a day that exists, leap day included", () => {
    expect(securityBountyStatusAt({ status: "open", closesAt: "2027-01-10T00:00:00.000Z" }, nowMs)).toBe("closed");
    expect(securityBountyStatusAt({ status: "open", closesAt: "2024-02-29T00:00:00.000Z" }, nowMs)).toBe("closed");
    expect(securityBountyStatusAt({ status: "open", closesAt: "2027-07-10T00:00:00.000Z" }, nowMs)).toBe("open");
  });

  it("does not close on a close time dated a day that does not exist", () => {
    for (const iso of ["2027-02-30T00:00:00.000Z", "2027-04-31T00:00:00.000Z", "2027-02-29T00:00:00.000Z"]) expect(securityBountyStatusAt({ status: "open", closesAt: iso }, nowMs)).toBe("open");
  });
});
