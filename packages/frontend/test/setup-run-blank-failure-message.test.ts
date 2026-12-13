// spec/frontend/requests.md, "Loading, empty, stale, denied, invalid and unavailable remain distinct"
import { Cause } from "effect";
import { describe, expect, it } from "vitest";
import { failureMessage } from "../src/screens/setup/proposal/run.ts";

describe("a setup run failure message with nothing to read", () => {
  it("falls back instead of showing a blank message", () => {
    expect(failureMessage(Cause.fail(new Error("")), "fallback")).toBe("fallback");
    expect(failureMessage(Cause.fail(new Error("   ")), "fallback")).toBe("fallback");
    expect(failureMessage(Cause.fail({ message: "\n\t" }), "fallback")).toBe("fallback");
  });

  it("keeps a message that says something, padding and all", () => {
    expect(failureMessage(Cause.fail(new Error("boom")), "fallback")).toBe("boom");
    expect(failureMessage(Cause.fail(new Error(" boom ")), "fallback")).toBe(" boom ");
  });
});
