// spec/frontend/monthLock.md, "A failed transaction locks or releases nothing, an included lock waits for the finalized read before the card shows it, and an included release lowers the shown total at once"
import { describe, expect, it } from "vitest";
import { contractError } from "../src/wallets/owner/pledgeRefusals.ts";

const invalidInput = { name: "InvalidInput", selector: "0x12345678" };

describe("pledge refusal matching", () => {
  it("does not match a longer error name or a hash starting with the selector", () => {
    expect(contractError(new Error("execution reverted: InvalidInputAmount()"), invalidInput)).toBe(false);
    expect(contractError(new Error(`tx 0x12345678${"ab".repeat(28)}`), invalidInput)).toBe(false);
  });

  it("still matches the named error and its bare selector", () => {
    expect(contractError(new Error("execution reverted: InvalidInput()"), invalidInput)).toBe(true);
    expect(contractError(new Error("revert data: 0x12345678"), invalidInput)).toBe(true);
    expect(contractError(new Error("insufficient funds"), invalidInput)).toBe(false);
  });
});
