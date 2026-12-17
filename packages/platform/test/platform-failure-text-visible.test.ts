// spec/points/window.md, "Publication needs a verified complete census; a failure keeps the previous window"
import { assert, describe, it } from "@effect/vitest";
import { failureText } from "../src/refusal.ts";

describe("failureText", () => {
  it("a whitespace-only message or tag names no failure, so the tag or Failure stands", () => {
    assert.strictEqual(failureText({ _tag: "EvidenceRefused", reason: "   " }), "EvidenceRefused");
    assert.strictEqual(failureText({ _tag: "EvidenceRefused", reason: "\u200b\u200b" }), "EvidenceRefused");
    assert.strictEqual(failureText({ _tag: "  " }), "Failure");
    assert.strictEqual(failureText({ _tag: "EvidenceRefused", reason: " census repeats " }), " census repeats ");
  });
});
