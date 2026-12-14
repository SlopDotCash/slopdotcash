// spec/points/window.md, "Publication needs a verified complete census; a failure keeps the previous window"
import { describe, expect, it } from "vitest";
import { failureText, stepRefusal } from "../src/refusal.ts";

describe("refusal text", () => {
  it("never throws on a throwing getter", () => {
    const error = {
      _tag: "Rejected",
      get reason(): string {
        throw new Error("boom");
      },
    };
    expect(failureText(error)).toBe("Rejected");
    const proxy = new Proxy({}, { get: () => { throw new Error("proxy boom"); } });
    expect(stepRefusal(proxy)).toBeUndefined();
    expect(failureText(proxy)).toBe("Failure");
  });

  it("still reads a plain refusal", () => {
    expect(failureText({ _tag: "Rejected", reason: "no" })).toBe("no");
    expect(stepRefusal({ event: { type: "open" }, state: "Closed" })).toBe("event open in state Closed");
  });
});
