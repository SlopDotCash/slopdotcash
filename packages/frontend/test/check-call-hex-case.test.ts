// spec/slopbot/humanChecks.md, "A payout the token refuses is credited inside the contract and shown as credited, never as paid, until its withdrawal is finalized"
import { describe, expect, it } from "vitest";
import { actionCall, depositCall } from "../src/wallets/checks/checkCalls.ts";

const contract = "0xAbC0000000000000000000000000000000000001";
const checkId = `0x${"AB".repeat(32)}`;

describe("human check calls in another hex case", () => {
  it("builds a deposit call for a checksummed contract and an uppercase check id", () => {
    expect(depositCall(contract, checkId, 1000n, 2500)).toBeDefined();
    expect(actionCall(contract, checkId, { kind: "collect" })).toBeDefined();
    expect(actionCall(contract.toLowerCase(), checkId.toLowerCase(), { kind: "assign", checker: contract })).toBeDefined();
  });

  it("still refuses a short contract or check id", () => {
    expect(depositCall("0x1234", checkId, 1000n, 2500)).toBeUndefined();
    expect(actionCall(contract, "0x1234", { kind: "collect" })).toBeUndefined();
  });
});
