// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import { allocateByWeight, capFor, compareActors, cycleBounds, fundedMinor, shareBasisPoints } from "../src/projections/projectView.ts";

describe("project cycle recording spelling", () => {
  it("shows a padded cycle the same as an ordinary one", () => {
    expect(cycleBounds(" 2026-12 ")).toEqual(cycleBounds("2026-12"));
    expect(capFor({ cycleCaps: [{ cycleId: " 2026-12 ", monthlyCapMinor: 5n }], monthlyCapMinor: 9n } as never, " 2026-12 ")).toBe(5n);
    expect(capFor({ cycleCaps: [{ cycleId: "2026-11", monthlyCapMinor: 5n }], monthlyCapMinor: 9n } as never, "2026-12")).toBe(9n);
    expect(fundedMinor({ fundingState: " Committed ", committedMinor: 7n, monthlyCapMinor: 9n } as never)).toBe(7n);
    expect(compareActors({ id: " 2 ", login: " Bob " }, { id: "1", login: "alice" })).toBeGreaterThan(0);
    expect(shareBasisPoints({ maintainerShare: { setting: 500, history: [] } } as never, " 2026-12 ")).toBe(shareBasisPoints({ maintainerShare: { setting: 500, history: [] } } as never, "2026-12"));
    const leaders = (padded: boolean) => [
      { actor: { id: padded ? " 1 " : "1", login: padded ? " alice " : "alice" }, weight: 1n },
      { actor: { id: "2", login: "bob" }, weight: 1n },
    ];
    expect(allocateByWeight(3n, leaders(true))).toEqual(allocateByWeight(3n, leaders(false)));
  });

  it("still refuses an unknown cycle and an uncommitted pool", () => {
    expect(() => cycleBounds(" 2026-13 ")).toThrow(RangeError);
    expect(fundedMinor({ fundingState: " Pledged ", committedMinor: 7n, monthlyCapMinor: 9n } as never)).toBe(0n);
  });
});
