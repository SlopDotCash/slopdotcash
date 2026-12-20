// spec/points/window.md, "Publication needs a verified complete census; a failure keeps the previous window"
import { describe, expect, it } from "vitest";
import { failureText } from "../src/refusal.ts";

describe("failure text", () => {
  it("falls through a message that is only spaces to the next field and then the tag", () => {
    expect(failureText({ _tag: "EvidenceRefused", reason: "   ", message: "Value census repeats a source" })).toBe("Value census repeats a source");
    expect(failureText({ _tag: "EvidenceRefused", message: " \t " })).toBe("EvidenceRefused");
    expect(failureText({ _tag: "  ", message: "" })).toBe("Failure");
  });

  it("keeps a real message exactly as written", () => {
    expect(failureText({ _tag: "EvidenceRefused", reason: "  kept as written  " })).toBe("  kept as written  ");
  });
});
