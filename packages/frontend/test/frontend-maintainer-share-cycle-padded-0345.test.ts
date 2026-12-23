// spec/frontend/views.md, "A published maintainer share shows this month's share, and next month's while a change waits"
import { describe, expect, it } from "vitest";
import { maintainerShareLines } from "../src/projections/maintainerShare.ts";
const now = new Date("2026-12-15T00:00:00Z");
const project = (reward: Record<string, unknown>) => ({ reward: { kind: "monthly-pool", maintainerShare: 2000, ...reward } }) as never;
const deciders = "split among the maintainers who merge or close outside pull requests";
describe("maintainer share cycle recorded padded", () => {
  it("still shows this month's share on this month's cap", () => {
    const lines = maintainerShareLines(project({ monthlyCapMinor: "0", cycleCaps: [{ cycleId: " 2026-12 ", monthlyCapMinor: "250000000" }] }), now);
    expect(lines).toEqual({ notice: `Maintainer share: 20% of the monthly amount, ${deciders}.`, card: "Maintainer share 20%" });
    expect(maintainerShareLines(project({ monthlyCapMinor: "0", cycleCaps: [{ cycleId: "2026-12", monthlyCapMinor: "250000000" }] }), now)).toEqual(lines);
  });
  it("still hides the share over a zero cap for this month, and keeps the share in force", () => {
    expect(maintainerShareLines(project({ monthlyCapMinor: "250000000", cycleCaps: [{ cycleId: " 2026-12 ", monthlyCapMinor: "0" }] }), now)).toBeNull();
    const changing = maintainerShareLines(
      project({ monthlyCapMinor: "250000000", maintainerShare: 1000, maintainerShareHistory: [{ throughCycle: " 2026-12 ", basisPoints: 2000 }] }),
      now,
    );
    expect(changing).toEqual({
      notice: `Maintainer share: 20% of the monthly amount this month, 10% from January, ${deciders}.`,
      card: "Maintainer share 10% from January",
    });
  });
  it("still lets another month's cap leave this month alone", () => {
    const lines = maintainerShareLines(project({ monthlyCapMinor: "250000000", cycleCaps: [{ cycleId: " 2026-11 ", monthlyCapMinor: "0" }] }), now);
    expect(lines?.card).toBe("Maintainer share 20%");
  });
});
