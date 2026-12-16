// spec/frontend/monthLock.md, "A failed transaction locks or releases nothing, an included lock waits for the finalized read before the card shows it, and an included release lowers the shown total at once"
import { describe, expect, it } from "vitest";
import { contractError, lockRefusal } from "../src/wallets/owner/pledgeRefusals.ts";

describe("a lock refusal names its own contract error", () => {
  it("does not read a longer error name as the pledge error inside it", () => {
    expect(lockRefusal(new Error("execution reverted: InvalidInputValue()"))).toBeUndefined();
    expect(lockRefusal(new Error("PledgeTooLowXYZ"))).toBeUndefined();
    expect(contractError("xInvalidInput", { name: "InvalidInput", selector: "0x1234abcd" })).toBe(false);
  });

  it("still reads the named error and its selector", () => {
    expect(lockRefusal(new Error("execution reverted: InvalidInput()"))).toContain("months changed");
    expect(contractError("data: 0x1234abcd", { name: "InvalidInput", selector: "0x1234abcd" })).toBe(true);
    expect(contractError("data: 0x1234abcd0000", { name: "InvalidInput", selector: "0x1234abcd" })).toBe(true);
    expect(contractError("a0x1234abcd", { name: "InvalidInput", selector: "0x1234abcd" })).toBe(false);
  });
});
