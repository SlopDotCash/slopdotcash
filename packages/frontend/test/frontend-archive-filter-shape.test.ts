// spec/frontend/views.md, "Cycle archive filters keep only selections that a published cycle supports"
import { describe, expect, it } from "vitest";
import { requestedFilter } from "../src/screens/cycles/filters.ts";

describe("archive filter shape", () => {
  it("a filter no cycle supports is dropped", () => {
    expect(requestedFilter(new URLSearchParams("project=--&month=0000-01&state=-"))).toEqual({ projectFilter: "", monthFilter: "", stateFilter: "" });
    expect(requestedFilter(new URLSearchParams("project=-repo-&state=live-"))).toEqual({ projectFilter: "", monthFilter: "", stateFilter: "" });
  });
  it("real selections still keep", () => {
    expect(requestedFilter(new URLSearchParams("project=my-repo&month=2026-12&state=live"))).toEqual({ projectFilter: "my-repo", monthFilter: "2026-12", stateFilter: "live" });
  });
});
