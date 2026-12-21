// spec/frontend/views.md, "Cycle archive filters keep only selections that a published cycle supports"
import { describe, expect, it } from "vitest";
import { archiveOrder } from "../src/screens/cycles/filters.ts";

describe("cycle archive order", () => {
  it("orders hyphenated project ids by code units within a month", () => {
    const cycles = [
      { cycleId: "2026-12", projectId: "aa" },
      { cycleId: "2026-12", projectId: "a-b" },
    ];
    expect(archiveOrder(cycles as never).map((cycle) => cycle.projectId)).toEqual(["a-b", "aa"]);
  });
  it("still orders newer months first", () => {
    const cycles = [
      { cycleId: "2026-11", projectId: "aa" },
      { cycleId: "2026-12", projectId: "aa" },
    ];
    expect(archiveOrder(cycles as never).map((cycle) => cycle.cycleId)).toEqual(["2026-12", "2026-11"]);
  });
});
