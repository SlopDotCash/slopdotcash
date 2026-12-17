import { describe, expect, it } from "vitest";
import { decimalInt, reviveBigInt } from "../../conform-worker.ts";
describe("saved counterexample bigints", () => {
  it("does not write a bigint as a plain string", () => {
    expect(JSON.stringify({ trace: [1n] }, decimalInt)).not.toBe(JSON.stringify({ trace: ["1"] }, decimalInt));
  });
  it("revives a saved bigint on replay", () => {
    const saved = JSON.stringify({ trace: [{ amount: 9007199254740993n }, "1"] }, decimalInt);
    expect(JSON.parse(saved, reviveBigInt)).toEqual({ trace: [{ amount: 9007199254740993n }, "1"] });
  });
  it("leaves ordinary objects alone", () => {
    expect(JSON.parse('{"trace":[{"a":1}]}', reviveBigInt)).toEqual({ trace: [{ a: 1 }] });
  });
});
