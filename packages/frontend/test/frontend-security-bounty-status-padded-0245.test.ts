// spec/security/program.md, "Receipt terms come only from the open published revision"
import { describe, expect, it } from "vitest";
import { securityBountyStatusAt } from "../src/kernels/rewardSummary.ts";
describe("security bounty status recorded padded", () => {
  it("still closes on time and reads as its status", () => {
    expect(securityBountyStatusAt({ status: " Open ", closesAt: " 2026-12-01T00:00:00Z " } as never, Date.parse("2026-12-02T00:00:00Z"))).toBe("closed");
    expect(securityBountyStatusAt({ status: "OPEN", closesAt: "2026-12-03T00:00:00Z" } as never, Date.parse("2026-12-02T00:00:00Z"))).toBe("open");
    expect(securityBountyStatusAt({ status: " Paused ", closesAt: "2026-12-01T00:00:00Z" } as never, Date.parse("2026-12-02T00:00:00Z"))).toBe("paused");
    expect(securityBountyStatusAt({ status: "open", closesAt: null }, 0)).toBe("open");
  });
  it("still reads another status as itself", () => {
    expect(securityBountyStatusAt({ status: " Draft " } as never, 0)).toBe("draft");
    expect(securityBountyStatusAt({ status: "closed", closesAt: "2026-12-03T00:00:00Z" }, 0)).toBe("closed");
    expect(securityBountyStatusAt({ status: " Open ", closesAt: "not-a-date" } as never, 0)).toBe("open");
  });
});
