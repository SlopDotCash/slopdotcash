import { describe, expect, it } from "vitest";
import { sanitizeResultText } from "../src/scanner/inspect/model.ts";
describe("unreadable result limit", () => {
  it("an unreadable limit names the fallback, not almost the whole text", () => {
    expect(sanitizeResultText("abcdef", -1, "fallback")).toBe("fallback");
    expect(sanitizeResultText("abcdef", Number.NaN, "fallback")).toBe("fallback");
    expect(sanitizeResultText("abcdef", 3, "fallback")).toBe("abc");
  });
});
