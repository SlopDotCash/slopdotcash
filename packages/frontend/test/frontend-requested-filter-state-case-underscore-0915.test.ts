import { describe, expect, it } from "vitest";
import { requestedFilter } from "../src/screens/cycles/filters.ts";

describe("a cycle archive state in capitals or with underscores", () => {
  it("still filters that state", () => {
    expect(requestedFilter(new URLSearchParams("state=Payment_Ready")).stateFilter).toBe("payment-ready");
    expect(requestedFilter(new URLSearchParams("state=LIVE")).stateFilter).toBe("live");
    expect(requestedFilter(new URLSearchParams("state=payment+ready")).stateFilter).toBe("payment-ready");
    expect(requestedFilter(new URLSearchParams("state=live")).stateFilter).toBe("live");
    expect(requestedFilter(new URLSearchParams("state=live!")).stateFilter).toBe("");
    expect(requestedFilter(new URLSearchParams("project=abc-1&month=2026-01&state=LIVE"))).toEqual({
      projectFilter: "abc-1",
      monthFilter: "2026-01",
      stateFilter: "live",
    });
  });
});
