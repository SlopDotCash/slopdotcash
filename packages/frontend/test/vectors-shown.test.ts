import { describe, expect, it } from "vitest";
import { shown } from "../src/kernels/vectors.ts";

describe("shown", () => {
  it("distinguishes values JSON.stringify collides (spec/frontend/presentation.md, \"Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros\")", () => {
    expect(shown(1n)).not.toBe(shown("1n"));
    expect(shown({ x: 1n })).not.toBe(shown({ x: "1n" }));
    expect(shown(Number.NaN)).not.toBe(shown(null));
    expect(shown(Number.POSITIVE_INFINITY)).not.toBe(shown(null));
    expect(shown(-0)).not.toBe(shown(0));
    expect(shown({ a: undefined })).not.toBe(shown({}));
    expect(shown(new Date(0))).not.toBe(shown(new Date(0).toISOString()));
    expect(shown(new Map([["a", 1]]))).not.toBe(shown({}));
    expect(shown(new Set([1]))).not.toBe(shown({}));
    expect(shown(1n)).not.toBe(shown({ $bigint: "1" }));
    expect(shown(undefined)).not.toBe(shown({ $undefined: true }));
    expect(shown(Number.NaN)).not.toBe(shown({ $number: "NaN" }));
    expect(shown(new Date(0))).not.toBe(shown({ $date: new Date(0).toISOString() }));
    expect(shown(new Map([["a", 1]]))).not.toBe(shown({ $map: [["a", 1]] }));
    expect(shown(new Set([1]))).not.toBe(shown({ $set: [1] }));
    expect(shown({ $object: { a: 1 } })).not.toBe(shown({ a: 1 }));
    expect(shown(new Date(Number.NaN))).not.toBe(shown(null));
    expect(shown(new Date(Number.NaN))).not.toBe(shown({ $date: "invalid" }));
    expect(shown("plain")).toBe(shown("plain"));
    expect(shown({ a: 1 })).toBe(shown({ a: 1 }));
  });
});
