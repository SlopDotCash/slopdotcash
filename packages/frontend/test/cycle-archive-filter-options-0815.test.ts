// spec/frontend/views.md, "Cycle archive filters keep only selections that a published cycle supports"
import { describe, expect, it } from "vitest";
import { archiveView } from "../src/screens/cycles/filters.ts";

const cycles = [
  { projectId: "zeta", cycleId: "2026-12", state: "paid" },
  { projectId: "alpha", cycleId: "2026-12", state: "review" },
  { projectId: "mid", cycleId: "2026-11", state: "paid" },
  { projectId: "alpha", cycleId: "2026-11", state: "closed-no-awards" },
] as unknown as Parameters<typeof archiveView>[0];

describe("cycle archive filter options", () => {
  it("lists projects and states alphabetically and months newest first, each once", () => {
    const view = archiveView(cycles, { projectFilter: "", monthFilter: "", stateFilter: "" });
    expect(view.options.project).toEqual(["alpha", "mid", "zeta"]);
    expect(view.options.month).toEqual(["2026-12", "2026-11"]);
    expect(view.options.state).toEqual(["closed-no-awards", "paid", "review"]);
  });
});
