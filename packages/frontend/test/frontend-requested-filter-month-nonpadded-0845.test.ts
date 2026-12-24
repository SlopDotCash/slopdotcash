import { describe, expect, it } from "vitest";
import { requestedFilter } from "../src/screens/cycles/filters.ts";

describe("a cycle archive month without its leading zero", () => {
  it("still filters that month", () => {
    expect(requestedFilter(new URLSearchParams("month=2026-1")).monthFilter).toBe("2026-01");
    expect(requestedFilter(new URLSearchParams("month=2026-9")).monthFilter).toBe("2026-09");
    expect(requestedFilter(new URLSearchParams("month=2026-12")).monthFilter).toBe("2026-12");
    expect(requestedFilter(new URLSearchParams("month=2026-13")).monthFilter).toBe("");
    expect(requestedFilter(new URLSearchParams("month=2026-0")).monthFilter).toBe("");
    expect(requestedFilter(new URLSearchParams("project=abc-1&state=live&month=2026-1"))).toEqual({
      projectFilter: "abc-1",
      monthFilter: "2026-01",
      stateFilter: "live",
    });
  });
});
