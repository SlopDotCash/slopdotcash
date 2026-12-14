// spec/security/program.md, "Receipt terms come only from the open published revision"
import { describe, expect, it } from "vitest";
import { securityBountyStatusAt } from "../src/kernels/rewardSummary.ts";

const nowMs = Date.parse("2026-12-14T00:00:00.000Z");

describe("security bounty status", () => {
  it("an unparseable closesAt closes the bounty instead of leaving it open forever (spec/security/program.md, \"Receipt terms come only from the open published revision\")", () => {
    expect(securityBountyStatusAt({ status: "open", closesAt: "not-a-date" }, nowMs)).toBe("closed");
    expect(securityBountyStatusAt({ status: "open", closesAt: "2026-13-40T00:00:00.000Z" }, nowMs)).toBe("closed");
    expect(securityBountyStatusAt({ status: "open", closesAt: "" }, nowMs)).toBe("closed");
  });

  it("valid closing times and other statuses are unchanged", () => {
    expect(securityBountyStatusAt({ status: "open", closesAt: "2026-12-13T00:00:00.000Z" }, nowMs)).toBe("closed");
    expect(securityBountyStatusAt({ status: "open", closesAt: "2026-12-15T00:00:00.000Z" }, nowMs)).toBe("open");
    expect(securityBountyStatusAt({ status: "open", closesAt: null }, nowMs)).toBe("open");
    expect(securityBountyStatusAt({ status: "open" }, nowMs)).toBe("open");
    expect(securityBountyStatusAt({ status: "paused", closesAt: "not-a-date" }, nowMs)).toBe("paused");
  });
});
