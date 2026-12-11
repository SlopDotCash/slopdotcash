// spec/contracts/evmPrize.md, "Anyone commits each chunk of the proposed split once, after its 72-hour review has passed without an objection"; spec/contracts/evmPrize.md, "The sponsor withdraws nothing while the pot is locked"
import type { PrizePot } from "@repo/settlement/client";
import { describe, expect, it } from "vitest";
import { splitCommitted, splitText, withdrawable } from "../src/screens/prizes/text.ts";

const potWithSplit = (chunks: number, committedChunks: number): PrizePot =>
  ({
    rule: "split",
    windowEnd: 1_000,
    payoutDeadline: 2_000,
    chain: {
      freeBalance: "100",
      split: { round: 1, proposedAt: 1_000, reviewEndsAt: 1_100, objected: false, voided: false, committedChunks, chunks },
    },
  }) as unknown as PrizePot;

describe("prize split committed chunks", () => {
  it("reads committedChunks as the contract's chunk bitmask", () => {
    expect(splitCommitted(potWithSplit(1, 0b1))).toBe(true);
    expect(splitCommitted(potWithSplit(2, 0b11))).toBe(true);
    expect(splitCommitted(potWithSplit(3, 0b111))).toBe(true);
    expect(splitCommitted(potWithSplit(10, 0b11_1111_1111))).toBe(true);
  });

  it("does not call a partly committed split committed", () => {
    expect(splitCommitted(potWithSplit(2, 0b01))).toBe(false);
    expect(splitCommitted(potWithSplit(2, 0b10))).toBe(false);
    expect(splitCommitted(potWithSplit(3, 0b101))).toBe(false);
    expect(splitCommitted(potWithSplit(0, 0))).toBe(false);
  });

  it("shows a fully committed multi-chunk split as committed and withdrawable", () => {
    const pot = potWithSplit(2, 0b11);
    expect(splitText(pot)).toBe("Committed");
    expect(withdrawable(pot, 2_000)).toBe(true);
  });
});
