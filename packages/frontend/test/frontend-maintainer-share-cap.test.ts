// spec/frontend/views.md, "A published maintainer share shows this month's share, and next month's while a change waits"
import { describe, expect, it } from "vitest";
import { maintainerShareLines } from "../src/projections/maintainerShare.ts";

const lines = (maintainerShare: number) =>
  maintainerShareLines(
    { reward: { kind: "monthly-pool", monthlyCapMinor: "1000000", maintainerShare } } as never,
    new Date("2026-12-15T00:00:00Z"),
  );

describe("maintainer share bounds", () => {
  it("reads a share past the 30% cap, or a fractional one, as none", () => {
    expect(lines(15000)?.card).toBe("Maintainer share none");
    expect(lines(3001)?.card).toBe("Maintainer share none");
    expect(lines(1500.5)?.card).toBe("Maintainer share none");
  });
  it("still shows a share inside the cap", () => {
    expect(lines(3000)?.card).toBe("Maintainer share 30%");
    expect(lines(2000)?.card).toBe("Maintainer share 20%");
    expect(lines(1550)?.card).toBe("Maintainer share 15.5%");
  });
});
