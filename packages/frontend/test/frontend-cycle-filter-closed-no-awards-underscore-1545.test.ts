import { describe, expect, it } from "vitest";
import { requestedFilter } from "../src/screens/cycles/filters.ts";

describe("a cycle filter recorded with underscores", () => {
  it("still filters the archive", () => {
    expect(requestedFilter(new URLSearchParams("project=My_Project&month=2026/2&state=closed_no_awards"))).toEqual({
      projectFilter: "my-project",
      monthFilter: "2026-02",
      stateFilter: "closed-no-awards",
    });
    expect(requestedFilter(new URLSearchParams("project=my-project&month=2026-02&state=payment-ready"))).toEqual({
      projectFilter: "my-project",
      monthFilter: "2026-02",
      stateFilter: "payment-ready",
    });
  });
  it("still drops a value that does not fit", () => {
    expect(requestedFilter(new URLSearchParams("project=bad!&month=2026-13&state=closed!"))).toEqual({
      projectFilter: "",
      monthFilter: "",
      stateFilter: "",
    });
  });
});
