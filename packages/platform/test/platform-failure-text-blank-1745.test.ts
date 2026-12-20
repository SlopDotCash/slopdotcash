import { describe, expect, it } from "vitest";
import { failureText } from "../src/refusal.ts";

describe("failureText blank fields", () => {
  it("skips a blank reason or message and never returns a blank tag", () => {
    expect(failureText({ _tag: "EvidenceRefused", reason: "   " })).toBe("EvidenceRefused");
    expect(failureText({ _tag: "EvidenceRefused", reason: " ", message: "read failed" })).toBe("read failed");
    expect(failureText({ _tag: "  ", reason: "" })).toBe("Failure");
    expect(failureText({ _tag: "EvidenceRefused", reason: "Value census repeats a source" })).toBe(
      "Value census repeats a source",
    );
  });
});
