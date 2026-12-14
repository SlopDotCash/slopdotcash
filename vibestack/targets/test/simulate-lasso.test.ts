import { describe, expect, it } from "@effect/vitest";
import { stateKey } from "../../simulate.ts";

// lasso reads a repeated state key as a loop that can run for ever, so the key must
// identify exactly the equal states: no more (a false loop can break a leadsTo rule
// on a cycle that never closes), no less (a missed repeat hides a real loop).
describe("lasso state key", () => {
  it("tells a bigint amount from its decimal string", () => {
    expect(stateKey({ amount: 5n })).not.toBe(stateKey({ amount: "5" }));
    expect(stateKey({ amount: 5n })).toBe(stateKey({ amount: 5n }));
    expect(stateKey(5n)).not.toBe(stateKey(5));
  });

  it("keys the same record alike whatever its key order, at any depth", () => {
    expect(stateKey({ a: 1, b: { c: 2, d: 3 } })).toBe(stateKey({ b: { d: 3, c: 2 }, a: 1 }));
    expect(stateKey({ a: 1, b: 2 })).not.toBe(stateKey({ a: 1, b: 3 }));
  });

  it("keeps arrays ordered and tells maps and sets from empty records", () => {
    expect(stateKey([1, 2])).not.toBe(stateKey([2, 1]));
    expect(stateKey(new Map([["a", 1n]]))).not.toBe(stateKey({}));
    expect(stateKey(new Map([["a", 1], ["b", 2]]))).toBe(stateKey(new Map([["b", 2], ["a", 1]])));
    expect(stateKey(new Set([1n, 2n]))).toBe(stateKey(new Set([2n, 1n])));
    expect(stateKey(new Set(["1"]))).not.toBe(stateKey(new Set([1n])));
  });

  it("tells null, undefined, NaN and a missing key apart", () => {
    expect(stateKey({ a: null })).not.toBe(stateKey({ a: undefined }));
    expect(stateKey({ a: undefined })).not.toBe(stateKey({}));
    expect(stateKey({ a: Number.NaN })).not.toBe(stateKey({ a: null }));
  });
});
