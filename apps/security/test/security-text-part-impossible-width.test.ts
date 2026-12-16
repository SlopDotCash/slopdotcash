import { describe, expect, it } from "vitest";
import { textPartEnds } from "../src/scanner/inspect/textParts.ts";
describe("text part width", () => {
  it("an impossible width cuts no parts", () => {
    const bytes = new TextEncoder().encode("hello world");
    expect(textPartEnds(bytes, Number.NaN)).toEqual([]);
    expect(textPartEnds(bytes, 0.5)).toEqual([]);
    expect(textPartEnds(bytes, 0)).toEqual([]);
    expect(textPartEnds(bytes, -3)).toEqual([]);
  });
  it("a whole width still cuts", () => {
    expect(textPartEnds(new TextEncoder().encode("hello"), 2)).toEqual([2, 4, 5]);
  });
});
