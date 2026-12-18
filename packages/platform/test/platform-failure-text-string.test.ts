// spec/points/window.md, "Publication needs a verified complete census; a failure keeps the previous window"
import { describe, expect, it } from "vitest";
import { failureText } from "../src/refusal.ts";

describe("failureText string failures", () => {
  it("keeps the message of a failure thrown as a plain string", () => {
    expect(failureText("User rejected the request")).toBe("User rejected the request");
    expect(failureText("  boom  ")).toBe("  boom  ");
  });

  it("still falls back for blank strings and non-string failures", () => {
    expect(failureText("")).toBe("Failure");
    expect(failureText("   ")).toBe("Failure");
    expect(failureText(42)).toBe("Failure");
    expect(failureText({ message: "boom" })).toBe("boom");
    expect(failureText({ _tag: "Nope" })).toBe("Nope");
  });
});
