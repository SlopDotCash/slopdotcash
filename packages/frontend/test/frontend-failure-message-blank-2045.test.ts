// spec/frontend/requests.md, "Loading, empty, stale, denied, invalid and unavailable remain distinct"
import { Cause } from "effect";
import { describe, expect, it } from "vitest";
import { failureMessage } from "../src/screens/setup/proposal/run.ts";

describe("failure message", () => {
  it("falls back when the failure message is blank", () => {
    expect(failureMessage(Cause.fail(new Error("   ")), "Could not load.")).toBe("Could not load.");
    expect(failureMessage(Cause.fail(new Error("  nope  ")), "Could not load.")).toBe("nope");
  });

  it("never returns a blank message", () => {
    expect(failureMessage(Cause.fail(new Error("")), "  ")).toBe("The request failed.");
  });
});
