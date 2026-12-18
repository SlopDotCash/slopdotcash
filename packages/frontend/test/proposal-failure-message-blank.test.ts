// spec/frontend/requests.md, "Loading, empty, stale, denied, invalid and unavailable remain distinct"
import { Cause } from "effect";
import { describe, expect, it } from "vitest";
import { failureMessage } from "../src/screens/setup/proposal/run.ts";

describe("proposal failure message", () => {
  it("falls back when the failure message is only whitespace", () => {
    expect(failureMessage(Cause.fail(new Error("   ")), "Something failed.")).toBe("Something failed.");
    expect(failureMessage(Cause.fail(new Error("")), "Something failed.")).toBe("Something failed.");
  });

  it("shows a real message, trimmed", () => {
    expect(failureMessage(Cause.fail(new Error("  denied  ")), "Something failed.")).toBe("denied");
  });
});
