// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { selectTextPartEnd, textPartEnds } from "../src/scanner/inspect/textParts.ts";

const bytes = new TextEncoder().encode("abcdefghij");

describe("text part width", () => {
  it("splits at whole byte offsets for a fractional width", () => {
    expect(textPartEnds(bytes, 2.5)).toEqual([2, 4, 6, 8, 10]);
    expect(selectTextPartEnd(bytes, 0, 2.5)).toBe(2);
  });

  it("still makes progress for a width below one byte", () => {
    expect(textPartEnds(bytes, 0.5)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it("keeps whole widths unchanged", () => {
    expect(textPartEnds(bytes, 3)).toEqual([3, 6, 9, 10]);
    expect(textPartEnds(new Uint8Array(0), 3)).toEqual([]);
  });
});
