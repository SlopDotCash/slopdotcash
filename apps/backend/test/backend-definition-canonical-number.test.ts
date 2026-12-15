// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { describe, expect, it } from "vitest";
import { canonical } from "../src/projects/owner/definition.ts";

describe("canonical manifest text", () => {
  it("tells a non-finite number and a bigint from null", () => {
    expect(canonical({ a: Number.NaN })).not.toBe(canonical({ a: null }));
    expect(canonical({ a: Number.POSITIVE_INFINITY })).toBe('{"a":Infinity}');
    expect(canonical(1n)).toBe("1n");
  });

  it("tells negative zero and undefined from zero and null", () => {
    expect(canonical({ a: -0 })).toBe('{"a":-0}');
    expect(canonical({ a: undefined })).not.toBe(canonical({ a: null }));
    expect(canonical(Symbol("x"))).not.toBe(canonical("Symbol(x)"));
  });

  it("keeps ordinary values in sorted-key form", () => {
    expect(canonical({ b: 1, a: "x" })).toBe('{"a":"x","b":1}');
    expect(canonical(null)).toBe("null");
  });
});
