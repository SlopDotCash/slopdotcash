// spec/frontend/views.md, "A published maintainer share shows this month's share, and next month's while a change waits"
import { describe, expect, it } from "vitest";
import { maintainerShareLines, publishedShare } from "../src/projections/maintainerShare.ts";

const now = new Date("2026-12-15T00:00:00.000Z");
const project = (pad: boolean) =>
  ({
    reward: {
      kind: "monthly-pool",
      monthlyCapMinor: pad ? " 1000000 " : "1000000",
      cycleCaps: [{ cycleId: pad ? " 2026-12 " : "2026-12", monthlyCapMinor: pad ? " 2000000 " : "2000000" }],
      maintainerShare: 1000,
      maintainerShareHistory: [{ throughCycle: pad ? " 2026-11 " : "2026-11", basisPoints: 500 }],
    },
  }) as never;

describe("maintainer share padding", () => {
  it("shows the same share for a padded cycle as for an ordinary one", () => {
    expect(publishedShare(project(true), now)).toEqual(publishedShare(project(false), now));
    expect(maintainerShareLines(project(true), now)).toEqual(maintainerShareLines(project(false), now));
    expect(maintainerShareLines(project(false), now)).not.toBeNull();
  });
});
