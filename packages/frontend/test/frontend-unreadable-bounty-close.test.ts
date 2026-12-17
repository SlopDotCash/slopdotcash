import { describe, expect, it } from "vitest";
import { securityBountyStatusAt } from "../src/kernels/rewardSummary.ts";
describe("unreadable bounty close", () => {
  it("an unreadable bounty close date does not keep it open", () => {
    expect(securityBountyStatusAt({ status: "open", closesAt: "not-a-date" }, 0)).toBe("closed");
    expect(securityBountyStatusAt({ status: "open", closesAt: "" }, 0)).toBe("closed");
    expect(securityBountyStatusAt({ status: "open", closesAt: null }, 0)).toBe("open");
    expect(securityBountyStatusAt({ status: "open", closesAt: "2999-01-01T00:00:00.000Z" }, 0)).toBe("open");
    expect(securityBountyStatusAt({ status: "open", closesAt: "1970-01-01T00:00:00.000Z" }, 1)).toBe("closed");
  });
});
