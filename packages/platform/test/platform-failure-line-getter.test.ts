// spec/operations/paymentRun.md, "Each step of a payments run fails alone and the run reports every failure at its end"
import { Cause } from "effect";
import { describe, expect, it } from "vitest";
import { failureLine } from "../src/programExit.ts";

describe("failureLine", () => {
  it("never throws on a throwing getter", () => {
    const badMessage = {
      _tag: "Rejected",
      get message(): string {
        throw new Error("boom");
      },
    };
    expect(failureLine(Cause.fail(badMessage))).toBe("Rejected");
    const badTag = {
      get _tag(): string {
        throw new Error("tag boom");
      },
      message: "kept",
    };
    expect(failureLine(Cause.fail(badTag))).toBe("Defect: kept");
    const proxy = new Proxy({}, { get: () => { throw new Error("proxy boom"); } });
    expect(failureLine(Cause.fail(proxy))).toBe("Defect");
  });

  it("still reads a plain failure", () => {
    expect(failureLine(Cause.fail({ _tag: "Rejected", message: "no" }))).toBe("Rejected: no");
  });
});
