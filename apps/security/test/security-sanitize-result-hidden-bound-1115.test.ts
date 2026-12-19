// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { sanitizeResultText } from "../src/scanner/inspect/model.ts";

describe("sanitizeResultText", () => {
  it("keeps ordinary text and truncates to the bound as before", () => {
    expect(sanitizeResultText("plain result", 100, "fallback")).toBe("plain result");
    expect(sanitizeResultText("abcdef", 3, "fallback")).toBe("abc");
    expect(sanitizeResultText("a\u0000b", 100, "fallback")).toBe("a b");
    expect(sanitizeResultText("   ", 100, "fallback")).toBe("fallback");
  });

  it("replaces hidden characters with spaces but keeps joiners", () => {
    expect(sanitizeResultText("a\u202eb", 100, "fallback")).toBe("a b");
    expect(sanitizeResultText("a\ud800b", 100, "fallback")).toBe("a b");
    expect(sanitizeResultText("a\ue000b", 100, "fallback")).toBe("a b");
    expect(sanitizeResultText("a\u200db", 100, "fallback")).toBe("a\u200db");
  });

  it("stays within a negative or fractional bound", () => {
    expect(sanitizeResultText("abcdef", -1, "fallback")).toBe("fallback");
    expect(sanitizeResultText("abcdef", 0, "fallback")).toBe("fallback");
    expect(sanitizeResultText("abcdef", 2.9, "fallback")).toBe("ab");
    expect(sanitizeResultText("abcdef", Number.NaN, "fallback")).toBe("fallback");
  });
});
