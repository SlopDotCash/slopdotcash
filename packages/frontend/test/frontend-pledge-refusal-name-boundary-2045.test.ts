import { describe, expect, it } from "vitest";
import { contractError } from "../src/wallets/owner/pledgeRefusals.ts";

const invalidInput = { name: "InvalidInput", selector: "0x12345678" };

describe("contractError", () => {
  it("does not match a longer error name or hex string containing the token", () => {
    expect(contractError({ message: "execution reverted: InvalidInputAmount" }, invalidInput)).toBe(false);
    expect(contractError({ message: "execution reverted: 0x1234567890abcdef" }, invalidInput)).toBe(false);
  });
  it("still matches the error named on its own", () => {
    expect(contractError({ message: "execution reverted: InvalidInput" }, invalidInput)).toBe(true);
    expect(contractError({ message: "execution reverted: 0x12345678" }, invalidInput)).toBe(true);
  });
});
