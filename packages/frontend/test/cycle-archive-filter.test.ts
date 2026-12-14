// spec/frontend/views.md, "Cycle archive filters keep only selections that a published cycle supports"
import { describe, expect, it } from "vitest";
import { requestedFilter } from "../src/screens/cycles/filters.ts";

describe("cycle archive filter", () => {
  it("reads a project and state filter in either case", () => {
    const params = new URLSearchParams("project=SlopDotCash&month=%202026-12%20&state=Payment-Ready");
    expect(requestedFilter(params)).toEqual({ projectFilter: "slopdotcash", monthFilter: "2026-12", stateFilter: "payment-ready" });
  });

  it("still drops a filter no cycle supports", () => {
    const params = new URLSearchParams("project=not a project&state=Paid!");
    expect(requestedFilter(params)).toEqual({ projectFilter: "", monthFilter: "", stateFilter: "" });
  });
});
