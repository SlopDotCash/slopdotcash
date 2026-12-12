// spec/points/window.md, "Publication needs a verified complete census; a failure keeps the previous window"
import { describe, expect, it } from "vitest";
import { failureText, stepRefusal } from "../src/refusal.ts";

function throwing(key: string): Record<string, unknown> {
  const value: Record<string, unknown> = {};
  Object.defineProperty(value, key, {
    get() {
      throw new Error("boom");
    },
  });
  return value;
}

describe("refusal text for hostile error objects", () => {
  it("does not throw when a field getter throws", () => {
    expect(stepRefusal(throwing("event"))).toBeUndefined();
    expect(failureText(throwing("reason"))).toBe("Failure");
  });

  it("still describes an ordinary refused step", () => {
    expect(stepRefusal({ event: { type: "close" }, state: "Open" })).toBe("event close in state Open");
    expect(failureText({ _tag: "EvidenceRefused", reason: "Value census repeats a source" })).toBe(
      "Value census repeats a source",
    );
  });
});
