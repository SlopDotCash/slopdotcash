// spec/frontend/views.md, "Cycle archive filters keep only selections that a published cycle supports"
import { describe, expect, it } from "vitest";
import { requestedFilter } from "../src/screens/cycles/filters.ts";

describe("cycle filter recording spelling", () => {
  it("keeps a padded filter the same as an ordinary one", () => {
    expect(requestedFilter(new URLSearchParams("project=&project=%20Eliza%20&month=%202026-12%20&state=PAID"))).toEqual({ projectFilter: "eliza", monthFilter: "2026-12", stateFilter: "paid" });
    expect(requestedFilter(new URLSearchParams("project=eliza&month=2026-12&state=paid"))).toEqual({ projectFilter: "eliza", monthFilter: "2026-12", stateFilter: "paid" });
  });

  it("still drops a filter with other characters", () => {
    expect(requestedFilter(new URLSearchParams("project=eliza_os&month=2026-13&state=paid%20now"))).toEqual({ projectFilter: "", monthFilter: "", stateFilter: "" });
    expect(requestedFilter(new URLSearchParams(""))).toEqual({ projectFilter: "", monthFilter: "", stateFilter: "" });
  });
});
