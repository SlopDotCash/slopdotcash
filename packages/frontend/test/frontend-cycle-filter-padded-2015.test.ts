// spec/frontend/views.md, "Cycle archive filters keep only selections that a published cycle supports"
import { describe, expect, it } from "vitest";
import { archiveView, requestedFilter, selected } from "../src/screens/cycles/filters.ts";

describe("cycle archive filters", () => {
  it("reads a padded or upper-case selection as the same filter", () => {
    const params = new URLSearchParams("project= Demo &month= 2026-12 &state= Paid ");
    expect(requestedFilter(params)).toEqual({ projectFilter: "demo", monthFilter: "2026-12", stateFilter: "paid" });
  });

  it("does not read an unknown filter key as the state filter", () => {
    const filter = { projectFilter: "demo", monthFilter: "2026-12", stateFilter: "paid" };
    expect(selected(filter, "toString" as never)).toBe("");
  });

  it("matches a padded recorded cycle and offers each option once", () => {
    const cycles = [
      { projectId: " Demo ", cycleId: " 2026-12 ", state: " Paid " },
      { projectId: "demo", cycleId: "2026-12", state: "paid" },
      { projectId: " ", cycleId: "2026-11", state: "paid" },
    ] as never;
    const view = archiveView(cycles, { projectFilter: "demo", monthFilter: "2026-12", stateFilter: "paid" });
    expect(view.cycles).toHaveLength(2);
    expect(view.options).toEqual({ project: ["demo"], month: ["2026-12", "2026-11"], state: ["paid"] });
  });
});
