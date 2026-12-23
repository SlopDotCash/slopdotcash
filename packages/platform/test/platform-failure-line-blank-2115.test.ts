// spec/operations/paymentRun.md, "Each step of a payments run fails alone and the run reports every failure at its end"
import { Cause } from "effect";
import { describe, expect, it } from "vitest";
import { failureLine } from "../src/programExit.ts";
describe("failure recorded blank or padded", () => {
  it("still names its tag and message", () => {
    expect(failureLine(Cause.fail({ _tag: "CollectUsage", message: "   " }))).toBe("CollectUsage");
    expect(failureLine(Cause.fail({ _tag: " Rejected ", message: "  ", event: { type: "close" }, state: "Open" }))).toBe("Rejected: event close in state Open");
    expect(failureLine(Cause.fail({ _tag: " FeedRefused ", feed: "   ", reason: " down " }))).toBe("FeedRefused: reason=down");
    expect(failureLine(Cause.fail({ _tag: "  ", message: " down " }))).toBe("Defect: down");
  });
  it("still reads an ordinary failure line", () => {
    expect(failureLine(Cause.fail({ _tag: "NotCollected" }))).toBe("NotCollected");
    expect(failureLine(Cause.fail({ _tag: "CollectUsage", message: "Usage: collect <registry.json>" }))).toBe("CollectUsage: Usage: collect <registry.json>");
    expect(failureLine(Cause.fail({ _tag: "FeedRefused", feed: "prices", reason: "down" }))).toBe("FeedRefused: feed=prices, reason=down");
  });
});
