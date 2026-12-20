// spec/frontend/views.md, "Cycle archive filters keep only selections that a published cycle supports"
import { describe, expect, it } from "vitest";
import { archiveView } from "../src/screens/cycles/filters.ts";

const cycles = [
  { projectId: "", cycleId: "2026-12", state: "paid" },
  { projectId: " alpha ", cycleId: " 2026-12 ", state: " paid " },
  { projectId: "alpha", cycleId: "2026-12", state: "paid" },
] as never;
const none = { projectFilter: "", monthFilter: "", stateFilter: "" };

describe("archiveView blank and padded values", () => {
  it("offers each real value once, with no blank option", () => {
    const view = archiveView(cycles, none);
    expect(view.options.project).toEqual(["alpha"]);
    expect(view.options.month).toEqual(["2026-12"]);
    expect(view.options.state).toEqual(["paid"]);
  });

  it("matches a padded cycle under its trimmed project", () => {
    const view = archiveView(cycles, { ...none, projectFilter: "alpha" });
    expect(view.cycles).toHaveLength(2);
  });
});
