import { describe, expect, it } from "vitest";
import { canonicalJson } from "../src/admission/binding.ts";
describe("canonical json", () => {
  it("circular and non-json values encode without throwing or colliding", () => {
    const circular: Record<string, unknown> = { a: 1 };
    circular.self = circular;
    expect(canonicalJson(circular)).toBe('{"a":1,"self":circular}');
    expect(canonicalJson({ a: Number.NaN })).not.toBe(canonicalJson({ a: null }));
    expect(canonicalJson({ a: 1n })).toBe('{"a":1n}');
  });
  it("plain json still encodes canonically", () => {
    expect(canonicalJson({ b: 2, a: [1, undefined] })).toBe('{"a":[1,null],"b":2}');
  });
});
