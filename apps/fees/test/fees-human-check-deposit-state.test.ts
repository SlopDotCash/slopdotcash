// spec/fees/humanCheckResolutions.md, "The resolver signs resolve only for a recorded decision on a deposit the contract still holds as disputed"
import type { Hex } from "viem";
import { describe, expect, it } from "vitest";
import { depositRecordOf } from "../src/humanChecks/abi.ts";

const word = (value: number) => value.toString(16).padStart(64, "0");

// deposits() tuple: requester, openedAt, shareBps, state, checker, assignedAt,
// deliveredAt, amount, checkId, reportDigest, reasonDigest.
const answer = (state: number): Hex =>
  `0x${word(0x1111)}${word(1)}${word(8500)}${word(state)}${word(0x2222)}${word(2)}${word(3)}${word(100)}${word(0xaa)}${word(0xbb)}${word(0xcc)}`;

describe("depositRecordOf contract state", () => {
  it("classifies every HumanCheckDeposits.State value", () => {
    expect(depositRecordOf(answer(0))).toBe("NotHeld");
    expect(depositRecordOf(answer(1))).toBe("HeldOpen");
    expect(depositRecordOf(answer(2))).toBe("HeldOpen");
    expect(depositRecordOf(answer(3))).toBe("HeldOpen");
    expect(depositRecordOf(answer(4))).toBe("HeldDisputed");
    for (const state of [5, 6, 7, 8, 9, 10]) {
      expect(depositRecordOf(answer(state))).toBe("HeldSettled");
    }
  });

  it("refuses a state past the contract enum instead of calling it settled", () => {
    expect(depositRecordOf(answer(11))).toBeUndefined();
    expect(depositRecordOf(answer(255))).toBeUndefined();
  });
});
