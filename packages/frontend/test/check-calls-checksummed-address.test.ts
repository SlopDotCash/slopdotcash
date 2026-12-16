// spec/slopbot/humanChecks.md, "A claim waits 24 hours for the requester to assign the claimer's wallet on chain, and the record follows only the chain"
import { describe, expect, it } from "vitest";
import { actionCall, depositCall, isAddress, isWord } from "../src/wallets/checks/checkCalls.ts";

const checksummed = "0xde0B295669a9FD93d5F28D9Ec85E40f4cb697BAe";
const lower = checksummed.toLowerCase();
const upperWord = `0x${"AB".repeat(32)}`;
const lowerWord = upperWord.toLowerCase();

describe("human-check calls accept checksummed addresses and uppercase words", () => {
  it("reads a checksummed address and an uppercase word as the hex they name (spec/slopbot/humanChecks.md, \"A claim waits 24 hours for the requester to assign the claimer's wallet on chain, and the record follows only the chain\")", () => {
    expect(isAddress(checksummed)).toBe(true);
    expect(isWord(upperWord)).toBe(true);
    expect(isAddress("0x123")).toBe(false);
    expect(isWord("0xzz")).toBe(false);
  });

  it("builds the same deposit call from checksummed and lowercase spellings (spec/contracts/humanCheckDeposits.md, \"A deposit is the requester's exact amount within the fee and share bounds, and only while deposits are unpaused\")", () => {
    expect(depositCall(checksummed, upperWord, 100n, 8_500)).toEqual(depositCall(lower, lowerWord, 100n, 8_500));
    expect(depositCall(checksummed, upperWord, 100n, 8_500)).toBeDefined();
  });

  it("builds the same assign and deliver calls from checksummed and lowercase spellings (spec/slopbot/humanChecks.md, \"A claim waits 24 hours for the requester to assign the claimer's wallet on chain, and the record follows only the chain\")", () => {
    expect(actionCall(checksummed, upperWord, { kind: "assign", checker: checksummed })).toEqual(
      actionCall(lower, lowerWord, { kind: "assign", checker: lower }),
    );
    expect(actionCall(checksummed, upperWord, { kind: "deliver", reportDigest: upperWord })).toEqual(
      actionCall(lower, lowerWord, { kind: "deliver", reportDigest: lowerWord }),
    );
    expect(actionCall(checksummed, upperWord, { kind: "withdrawCredit", payee: checksummed })).toEqual(
      actionCall(lower, lowerWord, { kind: "withdrawCredit", payee: lower }),
    );
  });
});
