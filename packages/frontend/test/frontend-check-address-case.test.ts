// spec/contracts/humanCheckDeposits.md, "A deposit is the requester's exact amount within the fee and share bounds, and only while deposits are unpaused"
import { describe, expect, it } from "vitest";
import { depositCall, isAddress, isWord } from "../src/wallets/checks/checkCalls.ts";
describe("check address case", () => {
  it("a checksummed address and word still name their values", () => {
    expect(isAddress("0xAbCdEf0123456789AbCdEf0123456789AbCdEf01")).toBe(true);
    expect(isWord(`0x${"Ab".repeat(32)}`)).toBe(true);
    expect(depositCall("0xAbCdEf0123456789AbCdEf0123456789AbCdEf01", `0x${"Ab".repeat(32)}`, 1n, 5000)).toBeDefined();
  });
  it("a value naming no address still refuses", () => {
    expect(isAddress("0xzz")).toBe(false);
  });
});
