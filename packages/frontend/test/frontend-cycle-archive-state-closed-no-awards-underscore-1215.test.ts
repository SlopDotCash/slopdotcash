import { describe, expect, it } from "vitest";
import { requestedFilter } from "../src/screens/cycles/filters.ts";

describe("a cycle archive state written with underscores", () => {
  it("still filters that state", () => {
    expect(requestedFilter(new URLSearchParams("state=closed_no_awards")).stateFilter).toBe("closed-no-awards");
    expect(requestedFilter(new URLSearchParams("state=Payment_Ready")).stateFilter).toBe("payment-ready");
    expect(requestedFilter(new URLSearchParams("state=LIVE")).stateFilter).toBe("live");
    expect(requestedFilter(new URLSearchParams("state=closed-no-awards")).stateFilter).toBe("closed-no-awards");
  });
  it("still drops an invalid state and leaves project and month alone", () => {
    expect(requestedFilter(new URLSearchParams("state=live!")).stateFilter).toBe("");
    expect(requestedFilter(new URLSearchParams("project=abc-1&month=2026-01&state=closed_no_awards"))).toEqual({
      projectFilter: "abc-1",
      monthFilter: "2026-01",
      stateFilter: "closed-no-awards",
    });
  });
});
