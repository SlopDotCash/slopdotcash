// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { selectTextPartEnd, textPartEnds } from "../src/scanner/inspect/textParts.ts";

const bytes = new TextEncoder().encode("hello world\nnext");

describe("text part ends", () => {
  it("a NaN width covers the whole text instead of returning a NaN end", () => {
    expect(textPartEnds(bytes, Number.NaN)).toEqual([bytes.length]);
    expect(selectTextPartEnd(bytes, 0, Number.NaN)).toBe(bytes.length);
    expect(textPartEnds(bytes, Number.POSITIVE_INFINITY)).toEqual([bytes.length]);
  });

  it("a finite width still splits the text into parts", () => {
    expect(textPartEnds(bytes, 5)).toEqual([5, 10, 12, 16]);
  });
});
