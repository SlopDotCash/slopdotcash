// spec/settlement/prizePots.md, "Story: Create a prize pot"
import { describe, expect, it } from "vitest";
import { nextPrizeAttempt } from "../src/screens/prizes/requestKey.ts";

describe("prize create request key", () => {
  it("keeps the key for an unchanged retry and rotates it when the payload changes", () => {
    let made = 0;
    const makeKey = () => `key-${(made += 1)}`;
    const first = nextPrizeAttempt(null, "amount=100", makeKey);
    expect(nextPrizeAttempt(first, "amount=100", makeKey)).toBe(first);
    const edited = nextPrizeAttempt(first, "amount=200", makeKey);
    expect(edited.key).not.toBe(first.key);
    expect(nextPrizeAttempt(edited, "amount=200", makeKey)).toBe(edited);
  });
});
