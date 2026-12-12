import { describe, expect, it } from "vitest";
import { shown } from "../src/kernels/vectors.ts";

describe("shown", () => {
  it('distinguishes values JSON.stringify collides (spec/frontend/presentation.md, "Story: Read exact amounts in their own asset")', () => {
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
    expect(shown(/x/)).not.toBe(shown(new Error("y")));
    expect(shown(/x/)).not.toBe(shown({}));
    expect(shown(/x/)).not.toBe(shown(/y/));
    expect(shown(new Uint8Array([1, 2]))).not.toBe(shown({ 0: 1, 1: 2 }));
    expect(shown(new Uint8Array([1, 2]))).not.toBe(shown(new Uint8Array([1, 3])));
    expect(shown(new Number(1))).not.toBe(shown(1));
    expect(shown(Object(Symbol("a")))).not.toBe(shown(Object(Symbol("b"))));
    expect(shown(Object(1n))).not.toBe(shown(Object(2n)));
    expect(shown(() => 1)).not.toBe(shown(Symbol("a")));
    expect(shown(Symbol("a"))).not.toBe(shown(Symbol("b")));
    expect(shown("plain")).toBe(shown("plain"));
    expect(shown({ a: 1 })).toBe(shown({ a: 1 }));
  });
});
