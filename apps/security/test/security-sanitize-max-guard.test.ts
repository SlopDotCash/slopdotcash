// spec/security/admission.md, "Story: Review every acquired item before granting admission"
import { describe, expect, it } from "vitest";
import { sanitizeResultText } from "../src/scanner/inspect/model.ts";

describe("sanitizeResultText max", () => {
  it("falls back for a negative, fractional or non-finite max instead of slicing from the end", () => {
    expect(sanitizeResultText("abcdef", 3, "fallback")).toBe("abc");
    expect(sanitizeResultText("abcdef", -1, "fallback")).toBe("fallback");
    expect(sanitizeResultText("abcdef", 2.5, "fallback")).toBe("fallback");
    expect(sanitizeResultText("abcdef", Number.NaN, "fallback")).toBe("fallback");
    expect(sanitizeResultText("abcdef", Number.POSITIVE_INFINITY, "fallback")).toBe("fallback");
    expect(sanitizeResultText("abcdef", 0, "fallback")).toBe("fallback");
  });
});
