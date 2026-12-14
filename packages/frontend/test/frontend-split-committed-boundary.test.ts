// spec/contracts/evmPrize.md, "Anyone commits each chunk of the proposed split once, after its 72-hour review has passed without an objection"
import type { PrizePot } from "@repo/settlement/client";
import { describe, expect, it } from "vitest";
import { splitCommitted } from "../src/screens/prizes/text.ts";

const potWithSplit = (chunks: number, committedChunks: number): PrizePot => {
  const pot: unknown = { chain: { split: { chunks, committedChunks } } };
  return pot as PrizePot;
};

describe("prize split committed boundary", () => {
  it("does not read an inexact chunk mask as committed", () => {
    expect(splitCommitted(potWithSplit(60, 2 ** 60))).toBe(false);
    expect(splitCommitted(potWithSplit(1.5, 2 ** 1.5 - 1))).toBe(false);
    expect(splitCommitted(potWithSplit(Number.NaN, 0))).toBe(false);
    expect(splitCommitted(potWithSplit(2, 3))).toBe(true);
    expect(splitCommitted(potWithSplit(10, 0b11_1111_1111))).toBe(true);
    expect(splitCommitted(potWithSplit(2, 1))).toBe(false);
  });
});
