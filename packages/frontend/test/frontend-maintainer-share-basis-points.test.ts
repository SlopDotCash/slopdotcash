// spec/settlement/maintainerShare.md, "a maintainer share of 0 to 30% of the monthly amount, stored in basis points"; spec/frontend/views.md, "A published maintainer share shows this month's share, and next month's while a change waits"
import { describe, expect, it } from "vitest";
import { maintainerShareLines } from "../src/projections/maintainerShare.ts";

const now = new Date("2026-12-15T00:00:00.000Z");
const project = (maintainerShare: number, maintainerShareHistory?: ReadonlyArray<{ throughCycle: string; basisPoints: number }>) =>
  ({ reward: { kind: "monthly-pool", monthlyCapMinor: "1000000", maintainerShare, maintainerShareHistory } }) as never;

describe("maintainer share basis points", () => {
  it("a share outside whole basis points up to 3000 is not published", () => {
    expect(maintainerShareLines(project(3000), now)?.card).toBe("Maintainer share 30%");
    expect(maintainerShareLines(project(2000), now)?.card).toBe("Maintainer share 20%");
    expect(maintainerShareLines(project(3001), now)).toBeNull();
    expect(maintainerShareLines(project(10000), now)).toBeNull();
    expect(maintainerShareLines(project(123.45), now)).toBeNull();
    expect(maintainerShareLines(project(-1000), now)).toBeNull();
  });

  it("a history entry outside the range does not set this month's share", () => {
    const lines = maintainerShareLines(project(1000, [{ throughCycle: "2026-12", basisPoints: 10000 }]), now);
    expect(lines?.card).toBe("Maintainer share 10%");
  });
});
