// spec/frontend/views.md, "A published maintainer share shows this month's share, and next month's while a change waits"
import { describe, expect, it } from "vitest";
import { maintainerShareLines } from "../src/projections/maintainerShare.ts";

const now = new Date("2026-12-16T00:00:00.000Z");
const project = (maintainerShare: number, maintainerShareHistory?: ReadonlyArray<{ throughCycle: string; basisPoints: number }>) => ({
  reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", maintainerShare, ...(maintainerShareHistory ? { maintainerShareHistory } : {}) },
});

describe("maintainerShareLines", () => {
  it("shows a share inside the basis-point range", () => {
    expect(maintainerShareLines(project(1000), now)?.card).toBe("Maintainer share 10%");
    expect(maintainerShareLines(project(10_000), now)?.card).toBe("Maintainer share 100%");
  });

  it("shows no share for a setting outside the basis-point range", () => {
    expect(maintainerShareLines(project(15_000), now)).toBeNull();
    expect(maintainerShareLines(project(1250.5), now)).toBeNull();
    expect(maintainerShareLines(project(-100), now)).toBeNull();
  });

  it("shows no share when a history entry is outside the basis-point range", () => {
    expect(maintainerShareLines(project(1000, [{ throughCycle: "2027-01", basisPoints: 10_001 }]), now)).toBeNull();
  });
});
