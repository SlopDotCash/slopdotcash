// spec/contracts/humanCheckDeposits.md, "A deposit is the requester's exact amount within the fee and share bounds, and only while deposits are unpaused"; spec/contracts/humanCheckDeposits.md, "Before delivery the requester assigns a checker and may revoke at once for the whole fee"
import { describe, expect, it } from "vitest";
import { actionCall, depositCall } from "../src/wallets/checks/checkCalls.ts";

const zero = `0x${"0".repeat(40)}`;
const contract = `0x${"1".repeat(40)}`;
const party = `0x${"2".repeat(40)}`;
const word = `0x${"3".repeat(64)}`;

describe("human-check calls name a real contract and party", () => {
  it("refuses the zero address as the deposits contract", () => {
    expect(depositCall(zero, word, 1n, 1)).toBeUndefined();
    expect(actionCall(zero, word, { kind: "revoke" })).toBeUndefined();
  });

  it("refuses the zero address as checker or credit payee", () => {
    expect(actionCall(contract, word, { kind: "assign", checker: zero })).toBeUndefined();
    expect(actionCall(contract, word, { kind: "withdrawCredit", payee: zero })).toBeUndefined();
  });

  it("still builds calls naming a non-zero contract and party", () => {
    expect(depositCall(contract, word, 1n, 1)?.to).toBe(contract);
    expect(actionCall(contract, word, { kind: "assign", checker: party })?.to).toBe(contract);
    expect(actionCall(contract, word, { kind: "withdrawCredit", payee: party })?.to).toBe(contract);
  });
});
