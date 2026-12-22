// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import { capFor, compareActors, cycleBounds, fundedMinor } from "../src/projections/projectView.ts";

describe("project cycle recording spelling", () => {
  it("bounds, caps and funds a padded cycle the same as an ordinary one", () => {
    expect(cycleBounds(" 2026-12 ")).toEqual(cycleBounds("2026-12"));
    expect(() => cycleBounds(" not-a-cycle ")).toThrow(RangeError);
    const terms = { monthlyCapMinor: 100n, cycleCaps: [{ cycleId: " 2026-12 ", monthlyCapMinor: 250n }] } as never;
    expect(capFor(terms, " 2026-12 ")).toBe(250n);
    expect(capFor(terms, "2026-11")).toBe(100n);
    expect(fundedMinor({ fundingState: " Committed ", committedMinor: 300n, monthlyCapMinor: 250n } as never)).toBe(250n);
    expect(fundedMinor({ fundingState: " Pledged ", committedMinor: 300n, monthlyCapMinor: 250n } as never)).toBe(0n);
  });

  it("orders a padded actor login the same as an ordinary one", () => {
    expect(Math.sign(compareActors({ id: "2", login: " bob " }, { id: "1", login: "alice" }))).toBe(1);
    expect(Math.sign(compareActors({ id: "1", login: " alice " }, { id: "2", login: "bob" }))).toBe(-1);
  });
});
