// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { sanitizeResultText } from "../src/scanner/inspect/model.ts";

describe('scan result text invisibles (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("replaces invisible and bidi-control characters so a result path cannot spoof its name or pass as printable while showing nothing", () => {
    expect(sanitizeResultText("\u200b\u200b\u200b", 500, "fallback")).toBe("fallback");
    expect(sanitizeResultText("evil\u202etxt.exe", 500, "fallback")).toBe("evil txt.exe");
    expect(sanitizeResultText("a\u2028b", 500, "fallback")).toBe("a b");
    expect(sanitizeResultText("\ue000\ue001", 500, "fallback")).toBe("fallback");
    expect(sanitizeResultText("src/install.sh", 500, "fallback")).toBe("src/install.sh");
    expect(sanitizeResultText("family-\u{1f468}\u200d\u{1f469}.png", 500, "fallback")).toBe("family-\u{1f468}\u200d\u{1f469}.png");
  });
});
