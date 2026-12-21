// spec/frontend/views.md, "Cycle archive filters keep only selections that a published cycle supports"
import { describe, expect, it } from "vitest";
import { requestedFilter } from "../src/screens/cycles/filters.ts";

describe("requested archive filter spelling", () => {
  it("keeps a project, month and state written in capitals or padded", () => {
    const params = new URLSearchParams("project=%20Engine%20&month=%202026-12%20&state=Paid");
    expect(requestedFilter(params)).toEqual({ projectFilter: "engine", monthFilter: "2026-12", stateFilter: "paid" });
  });

  it("still drops a value no published cycle supports", () => {
    const params = new URLSearchParams("project=engine!&month=2026-13&state=paid");
    expect(requestedFilter(params)).toEqual({ projectFilter: "", monthFilter: "", stateFilter: "paid" });
  });
});
