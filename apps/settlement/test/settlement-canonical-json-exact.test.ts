// spec/settlement/monthlyCommitment.md, "The first authorization, signed attempts and freeze time are immutable"
import { describe, expect, it } from "vitest";
import { canonicalJson } from "../src/keeper/canonical.ts";

describe("canonical json", () => {
  it("canonicalises no value JSON cannot name exactly", () => {
    expect(canonicalJson({ a: Number.NaN })).toBe("{}");
    expect(canonicalJson([Number.POSITIVE_INFINITY])).toBe("undefined");
    expect(canonicalJson({ a: 1n })).toBe("{}");
    expect(canonicalJson(-0)).toBe("-0");
    const cyclic: { self?: unknown } = {};
    cyclic.self = cyclic;
    expect(canonicalJson(cyclic)).toBe("{}");
    expect(canonicalJson({ b: 1, a: [true, null, "x"] })).toBe('{"a":[true,null,"x"],"b":1}');
  });
});
