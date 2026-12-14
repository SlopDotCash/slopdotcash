import { describe, expect, it } from "vitest";
import { canonicalJson } from "../src/admission/binding.ts";

describe("canonicalJson non-finite numbers", () => {
  it("encodes Infinity, -Infinity, and NaN distinctly from null and each other", () => {
    expect(canonicalJson({ contribution: Number.POSITIVE_INFINITY })).toBe('{"contribution":Infinity}');
    expect(canonicalJson({ contribution: Number.NEGATIVE_INFINITY })).toBe('{"contribution":-Infinity}');
    expect(canonicalJson({ contribution: Number.NaN })).toBe('{"contribution":NaN}');
    expect(canonicalJson({ contribution: null })).toBe('{"contribution":null}');
  });

  it("reads an overflowing JSON number as the non-finite value it parses to", () => {
    const parsed = JSON.parse('{"contribution":1e999}') as unknown;
    expect(canonicalJson(parsed)).toBe('{"contribution":Infinity}');
    expect(canonicalJson({ contribution: 3 })).toBe('{"contribution":3}');
  });
});
