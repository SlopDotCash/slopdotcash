// spec/frontend/views.md, "A published maintainer share shows this month's share, and next month's while a change waits"
import { describe, expect, it } from "vitest";
import { maintainerShareLines } from "../src/projections/maintainerShare.ts";

const lines = (maintainerShare: number) =>
  maintainerShareLines(
    { reward: { kind: "monthly-pool", monthlyCapMinor: "1000000", maintainerShare } } as never,
    new Date("2026-12-18T00:00:00.000Z"),
  );

describe("maintainer share basis points", () => {
  it("shows a share within 0 to 100 percent", () => {
    expect(lines(2000)?.card).toBe("Maintainer share 20%");
    expect(lines(10_000)?.card).toBe("Maintainer share 100%");
  });

  it("does not publish a share above 100 percent or a fractional one", () => {
    expect(lines(15_000)).toBeNull();
    expect(lines(1250.5)).toBeNull();
    expect(lines(-500)).toBeNull();
  });
});
