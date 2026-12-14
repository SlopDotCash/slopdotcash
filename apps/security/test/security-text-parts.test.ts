// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { textPartEnds } from "../src/scanner/inspect/textParts.ts";

describe("textPartEnds", () => {
  it("never splits a multi-byte character, even when the width is narrower than it", () => {
    const text = "\u{1F600}a\u{1F600}b";
    const bytes = new TextEncoder().encode(text);
    for (const width of [1, 2, 3]) {
      const parts: string[] = [];
      let start = 0;
      for (const end of textPartEnds(bytes, width)) {
        parts.push(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(start, end)));
        start = end;
      }
      expect(parts.join("")).toBe(text);
      expect(parts).not.toContain("\uFFFD");
    }
  });
});
