import { describe, expect, it } from "vitest";
import { contractError } from "../src/wallets/owner/pledgeRefusals.ts";
describe("empty error selector", () => {
  it("an empty error selector or name matches no contract error", () => {
    expect(contractError("anything", { name: "", selector: "" })).toBe(false);
    expect(contractError("anything", { name: "  ", selector: "  " })).toBe(false);
    expect(contractError("reverted 0x1234abcd", { name: "PledgeTooLow", selector: "0x1234abcd" })).toBe(true);
    expect(contractError("PledgeTooLow", { name: "PledgeTooLow", selector: "0x1234abcd" })).toBe(true);
  });
});
