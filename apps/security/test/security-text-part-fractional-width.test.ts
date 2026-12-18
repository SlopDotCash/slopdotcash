// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { textPartEnds } from "../src/scanner/inspect/textParts.ts";

describe("textPartEnds", () => {
  it("a fractional part width still ends parts on whole bytes", () => {
    expect(textPartEnds(new Uint8Array(10), 2.5)).toEqual([2, 4, 6, 8, 10]);
    expect(textPartEnds(new Uint8Array(3), 0.5)).toEqual([1, 2, 3]);
    expect(textPartEnds(new TextEncoder().encode("ab\ncd\nef"), 3)).toEqual([3, 6, 8]);
  });
});
