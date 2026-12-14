// spec/security/admission.md, "An assessment is bound to its queued revision, commit and template"
import { describe, expect, it } from "vitest";
import { canonicalJson } from "../src/admission/binding.ts";

describe("canonicalJson identity", () => {
  it("does not collapse non-finite, bigint or circular values onto other values", () => {
    expect(canonicalJson({ a: Number.NaN })).not.toBe(canonicalJson({ a: null }));
    expect(canonicalJson({ a: Number.POSITIVE_INFINITY })).not.toBe(canonicalJson({ a: null }));
    expect(canonicalJson({ a: -0 })).not.toBe(canonicalJson({ a: 0 }));
    expect(canonicalJson({ a: 1n })).not.toBe(canonicalJson({ a: 1 }));
    const circular: Record<string, unknown> = { a: 1 };
    circular.self = circular;
    expect(canonicalJson(circular)).toBe('{"a":1,"self":circular@0}');
    const rootCycle: Record<string, unknown> = {};
    const rootChild: Record<string, unknown> = { p: rootCycle };
    rootCycle.a = rootChild;
    const childCycle: Record<string, unknown> = {};
    const childChild: Record<string, unknown> = {};
    childChild.p = childChild;
    childCycle.a = childChild;
    expect(canonicalJson(rootCycle)).toBe('{"a":{"p":circular@0}}');
    expect(canonicalJson(childCycle)).toBe('{"a":{"p":circular@1}}');
    const shallowArray: unknown[] = [];
    shallowArray.push(shallowArray);
    const deepInner: unknown[] = [];
    deepInner.push(deepInner);
    expect(canonicalJson(shallowArray)).toBe("[circular@0]");
    expect(canonicalJson([deepInner])).toBe("[[circular@1]]");
    expect(canonicalJson({ b: 2, a: 1 })).toBe('{"a":1,"b":2}');
  });
});
