// spec/frontend/views.md, "Cycle archive filters keep only selections that a published cycle supports"
import { describe, expect, it } from "vitest";
import { paidCycle } from "../src/screens/cycles/fixtures.ts";
import { archiveOrder, archiveView } from "../src/screens/cycles/filters.ts";

describe("cycle archive filter options", () => {
  it("lists projects and states alphabetically and months newest first", () => {
    const cycles = archiveOrder([
      { ...paidCycle, projectId: "zeta", cycleId: "2026-12", state: "paid" },
      { ...paidCycle, projectId: "alpha", cycleId: "2026-12", state: "review" },
      { ...paidCycle, projectId: "beta", cycleId: "2026-11", state: "closed-no-awards" },
      { ...paidCycle, projectId: "alpha", cycleId: "2026-11", state: "paid" },
    ]);
    const view = archiveView(cycles, { projectFilter: "", monthFilter: "", stateFilter: "" });
    expect(view.options).toEqual({
      project: ["alpha", "beta", "zeta"],
      month: ["2026-12", "2026-11"],
      state: ["closed-no-awards", "paid", "review"],
    });
  });
});
