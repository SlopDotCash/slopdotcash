// spec/frontend/views.md, "A published maintainer share shows this month's share, and next month's while a change waits"
import { describe, expect, it } from "vitest";
import { capFor, compareActors, cycleBounds, fundedMinor } from "../src/projections/projectView.ts";

describe("project cycle padding", () => {
  it("reads a padded cycle cap and funding state", () => {
    const terms = { monthlyCapMinor: 100n, cycleCaps: [{ cycleId: " 2026-12 ", monthlyCapMinor: 200n }] } as never;
    expect(capFor(terms, "2026-12")).toBe(200n);
    expect(capFor(terms, " 2026-12 ")).toBe(200n);
    expect(fundedMinor({ fundingState: " Committed ", committedMinor: 300n, monthlyCapMinor: 200n } as never)).toBe(200n);
    expect(cycleBounds(" 2026-12 ")).toEqual(cycleBounds("2026-12"));
  });

  it("still falls back for another cycle and orders padded logins alike", () => {
    const terms = { monthlyCapMinor: 100n, cycleCaps: [{ cycleId: "2026-12", monthlyCapMinor: 200n }] } as never;
    expect(capFor(terms, "2026-11")).toBe(100n);
    expect(fundedMinor({ fundingState: "pending", committedMinor: 300n, monthlyCapMinor: 200n } as never)).toBe(0n);
    expect(compareActors({ id: "1", login: " alice " }, { id: "1", login: "alice" })).toBe(0);
  });
});
