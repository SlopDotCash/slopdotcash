// spec/operations/paymentRun.md, "Each step of a payments run fails alone and the run reports every failure at its end"
import { Cause } from "effect";
import { describe, expect, it } from "vitest";
import { failureLine } from "../src/programExit.ts";

describe("failureLine", () => {
  it("a blank message does not mask the refused step or the tag", () => {
    expect(failureLine(Cause.fail({ _tag: "Rejected", message: "   ", event: { type: "close" }, state: { phase: "Open" } }))).toBe(
      "Rejected: event close in state Open",
    );
    expect(failureLine(Cause.fail({ _tag: "NotCollected", message: " \t" }))).toBe("NotCollected");
  });

  it("blank printable fields are left out of the line", () => {
    expect(failureLine(Cause.fail({ _tag: "ConfigInvalid", name: "  ", issue: "missing" }))).toBe("ConfigInvalid: issue=missing");
    expect(failureLine(Cause.fail({ _tag: "ConfigInvalid", name: " ", issue: "" }))).toBe("ConfigInvalid");
  });
});
