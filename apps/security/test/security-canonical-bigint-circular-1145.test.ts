// spec/security/admission.md, "An assessment is bound to its queued revision, commit and template"
import { describe, expect, it } from "vitest";
import { canonicalJson } from "../src/admission/binding.ts";

describe("canonicalJson refusal", () => {
  it("refuses a BigInt or circular value instead of throwing", () => {
    expect(canonicalJson({ a: 1n, b: 2 })).toBe('{"b":2}');
    expect(canonicalJson([1n, 2])).toBe("[null,2]");
    const circular: Record<string, unknown> = { b: 2 };
    circular.self = circular;
    expect(canonicalJson(circular)).toBe('{"b":2}');
    const shared = { x: 1 };
    expect(canonicalJson({ first: shared, second: shared })).toBe('{"first":{"x":1},"second":{"x":1}}');
  });
});
