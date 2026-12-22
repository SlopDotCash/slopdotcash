// spec/frontend/views.md, "A published maintainer share shows this month's share, and next month's while a change waits"
import { describe, expect, it } from "vitest";
import { maintainerShareLines, publishedShare } from "../src/projections/maintainerShare.ts";

const project = (padded: boolean) => ({
  reward: {
    kind: padded ? " Monthly-Pool " : "monthly-pool",
    monthlyCapMinor: padded ? " 1000000 " : "1000000",
    cycleCaps: [{ cycleId: padded ? " 2026-12 " : "2026-12", monthlyCapMinor: padded ? " 1000000 " : "1000000" }],
    maintainerShare: 500,
    maintainerShareHistory: [{ throughCycle: padded ? " 2026-11 " : "2026-11", basisPoints: 500 }],
  },
});
const now = new Date("2026-12-22T12:00:00Z");

describe("maintainer share recording spelling", () => {
  it("shows a padded share the same as an ordinary one", () => {
    expect(publishedShare(project(true) as never, now)).toEqual(publishedShare(project(false) as never, now));
    expect(publishedShare(project(false) as never, now).tag).not.toBe("NoShare");
    expect(maintainerShareLines(project(true) as never, now)).toEqual(maintainerShareLines(project(false) as never, now));
    expect(maintainerShareLines(project(false) as never, now)).not.toBeNull();
  });

  it("still shows no share without a pool reward", () => {
    expect(maintainerShareLines({ reward: { kind: " external-prize-share " } } as never, now)).toBeNull();
  });
});
