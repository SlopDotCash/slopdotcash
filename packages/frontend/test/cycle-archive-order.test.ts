// spec/frontend/views.md, "Cycle archive filters keep only selections that a published cycle supports"
import { describe, expect, it } from "vitest";
import { paidCycle } from "../src/screens/cycles/fixtures.ts";
import { archiveOrder } from "../src/screens/cycles/filters.ts";

describe("cycle archive order", () => {
  it("orders same-month projects by code unit, not by the viewer's locale", () => {
    const entry = (projectId: string) => ({ ...paidCycle, cycleId: "2026-12", projectId });
    // In da-DK collation "aa" reads as å and sorts after "ab"; the archive must not reshuffle per viewer.
    expect(archiveOrder([entry("ab"), entry("aa")]).map((cycle) => cycle.projectId)).toEqual(["aa", "ab"]);
    expect(archiveOrder([entry("aa"), { ...entry("zz"), cycleId: "2027-01" }]).map((cycle) => cycle.projectId)).toEqual(["zz", "aa"]);
  });
});
