// spec/frontend/views.md, "A published maintainer share shows this month's share, and next month's while a change waits"
import { describe, expect, it } from "vitest";
import { maintainerShareLines, publishedShare } from "../src/projections/maintainerShare.ts";

const now = new Date("2026-12-15T00:00:00.000Z");
const project = (pad: (value: string) => string) =>
  ({
    reward: {
      kind: pad("monthly-pool"),
      monthlyCapMinor: pad("1000000"),
      cycleCaps: [{ cycleId: pad("2026-12"), monthlyCapMinor: pad("2000000") }],
      maintainerShare: 1000,
      maintainerShareHistory: [{ throughCycle: pad("2026-11"), basisPoints: 500 }],
    },
  }) as never;
const padded = (value: string) => ` ${value} `;
const plain = (value: string) => value;

describe("maintainer share recording spelling", () => {
  it("shows the same share for a padded pool as for an ordinary one", () => {
    expect(publishedShare(project(padded), now)).toEqual(publishedShare(project(plain), now));
    expect(maintainerShareLines(project(padded), now)).toEqual(maintainerShareLines(project(plain), now));
    expect(maintainerShareLines(project(plain), now)).not.toBeNull();
    expect(maintainerShareLines({ reward: { kind: "external-prize-share" } } as never, now)).toBeNull();
  });
});
