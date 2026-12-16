// spec/points/window.md, "Publication needs a verified complete census; a failure keeps the previous window"
import { describe, expect, it } from "vitest";
import { failureText } from "../src/refusal.ts";

describe("failure text for blank fields", () => {
  it("skips a whitespace-only reason for the next field or the tag", () => {
    expect(failureText({ _tag: "EvidenceRefused", reason: "   " })).toBe("EvidenceRefused");
    expect(failureText({ _tag: "EvidenceRefused", reason: " \n ", message: "real cause" })).toBe("real cause");
  });

  it("falls back to Failure for a whitespace-only tag", () => {
    expect(failureText({ _tag: "  ", reason: "" })).toBe("Failure");
    expect(failureText({ _tag: "EvidenceRefused", reason: "Value census repeats a source" })).toBe(
      "Value census repeats a source",
    );
  });
});
