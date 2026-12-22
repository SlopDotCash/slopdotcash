// spec/frontend/views.md, "A published maintainer share shows this month's share, and next month's while a change waits"
import { describe, expect, it } from "vitest";
import { maintainerShareLines, publishedShare } from "../src/projections/maintainerShare.ts";

const project = (padded: boolean) =>
  ({
    reward: {
      kind: "monthly-pool",
      monthlyCapMinor: padded ? " 0 " : "0",
      cycleCaps: [{ cycleId: padded ? " 2026-12 " : "2026-12", monthlyCapMinor: padded ? " 2000000 " : "2000000" }],
      maintainerShare: 500,
      maintainerShareHistory: [{ throughCycle: padded ? " 2026-12 " : "2026-12", basisPoints: 250 }],
    },
  }) as never;

describe("maintainer share recording spelling", () => {
  it("shows a padded maintainer share the same as an ordinary one", () => {
    const now = new Date("2026-12-15T00:00:00.000Z");
    expect(publishedShare(project(true), now)).toEqual(publishedShare(project(false), now));
    expect(maintainerShareLines(project(true), now)).toEqual(maintainerShareLines(project(false), now));
    expect(maintainerShareLines(project(false), now)).not.toBeNull();
  });
});
