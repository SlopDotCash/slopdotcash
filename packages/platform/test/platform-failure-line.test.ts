// spec/operations/paymentRun.md, "Each step of a payments run fails alone and the run reports every failure at its end"
import { Cause } from "effect";
import { describe, expect, it } from "vitest";
import { failureLine } from "../src/programExit.ts";

describe("failureLine", () => {
  it("stays one line whatever line breaks the error carries", () => {
    expect(failureLine(Cause.fail({ _tag: "CollectUsage", message: "first\nsecond\r\nthird" }))).toBe("CollectUsage: first second third");
    expect(failureLine(Cause.fail({ _tag: "Bad\nTag", message: "kept" }))).toBe("Bad Tag: kept");
    expect(failureLine(Cause.fail({ _tag: "CollectUsage", message: "plain" }))).toBe("CollectUsage: plain");
  });
});
