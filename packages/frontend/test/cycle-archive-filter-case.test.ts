// spec/frontend/views.md, "Cycle archive filters keep only selections that a published cycle supports"
import { describe, expect, it } from "vitest";
import { requestedFilter } from "../src/screens/cycles/filters.ts";

describe("requestedFilter", () => {
  it("a filter typed with capitals or surrounding space still selects its cycles", () => {
    const params = new URLSearchParams({ project: " Foo-Bar ", month: " 2026-12 ", state: "Paid" });
    expect(requestedFilter(params)).toEqual({ projectFilter: "foo-bar", monthFilter: "2026-12", stateFilter: "paid" });
  });
});
