// spec/operations/paymentRun.md, "Each step of a payments run fails alone and the run reports every failure at its end"
import { Cause } from "effect";
import { describe, expect, it } from "vitest";
import { failureLine } from "../src/programExit.ts";

function throwing(key: string, rest: Record<string, unknown>): Record<string, unknown> {
  const value: Record<string, unknown> = { ...rest };
  Object.defineProperty(value, key, {
    get() {
      throw new Error("boom");
    },
  });
  return value;
}

describe("failureLine for hostile error objects", () => {
  it("does not throw when the _tag or message getter throws", () => {
    expect(failureLine(Cause.fail(throwing("_tag", { message: "disk full" })))).toBe("Defect: disk full");
    expect(failureLine(Cause.fail(throwing("message", { _tag: "CollectUsage" })))).toBe("CollectUsage");
    expect(failureLine(Cause.fail(throwing("feed", { _tag: "FeedRefused", reason: "stale" })))).toBe(
      "FeedRefused: reason=stale",
    );
  });

  it("still describes an ordinary failure", () => {
    expect(failureLine(Cause.fail({ _tag: "CollectUsage", message: "bad input" }))).toBe("CollectUsage: bad input");
    expect(failureLine(Cause.fail(new Error("kaput")))).toBe("Error: kaput");
  });
});
