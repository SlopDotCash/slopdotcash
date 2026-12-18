// spec/settlement/monthlyCommitment.md, "The first authorization, signed attempts and freeze time are immutable"
import { assert, describe, it } from "@effect/vitest";
import { canonicalJson } from "../src/keeper/canonical.ts";

describe("canonicalJson non-JSON values", () => {
  it("encodes bigint, non-finite and negative-zero numbers distinctly instead of throwing or colliding with null and zero", () => {
    assert.notStrictEqual(canonicalJson(1n), canonicalJson(1));
    assert.notStrictEqual(canonicalJson(1n), canonicalJson("1"));
    assert.notStrictEqual(canonicalJson(Number.NaN), canonicalJson(null));
    assert.notStrictEqual(canonicalJson(Number.POSITIVE_INFINITY), canonicalJson(Number.NEGATIVE_INFINITY));
    assert.notStrictEqual(canonicalJson(-0), canonicalJson(0));
    assert.strictEqual(canonicalJson({ amount: 2n }), canonicalJson({ amount: 2n }));
  });

  it("encodes circular, Date, Map and Set values distinctly instead of overflowing or colliding with an empty object", () => {
    const cyclic: { self?: unknown } = {};
    cyclic.self = cyclic;
    assert.strictEqual(canonicalJson(cyclic), '{"self":circular}');
    assert.notStrictEqual(canonicalJson(new Date(0)), canonicalJson({}));
    assert.notStrictEqual(canonicalJson(new Map([["a", 1]])), canonicalJson({ a: 1 }));
    assert.notStrictEqual(canonicalJson(new Set([1, 2])), canonicalJson([1, 2]));
    assert.strictEqual(canonicalJson(new Set([2, 1])), canonicalJson(new Set([1, 2])));
  });
});
