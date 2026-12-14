// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { isLetter, isSchemeChar, isSpace } from "../src/kernels/errorText.ts";

describe("error text characters", () => {
  it("does not judge a multi-character string as one character", () => {
    expect(isLetter("aa")).toBe(false);
    expect(isLetter("a")).toBe(true);
    expect(isSpace("\u2000x")).toBe(false);
    expect(isSpace(" ")).toBe(true);
    expect(isSchemeChar("a1")).toBe(false);
    expect(isSchemeChar("1")).toBe(true);
    expect(isLetter("")).toBe(false);
  });
});
