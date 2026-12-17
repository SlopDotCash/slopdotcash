import { describe, expect, it } from "vitest";
import { deploymentCheck } from "../src/wallets/owner/ownerDecisions.ts";
describe("cased deployment identity", () => {
  it("a cased deployment identity still names the same deployment", () => {
    const address = "0xabcdefabcdefabcdefabcdefabcdefabcdefabcd";
    const read = { code: "0xABCD", slotValid: true, slotZero: true, slot: "0x00", implementationCode: "0x", token: address.toUpperCase().replace("0X", "0x"), owner: address, feeRecipient: address, factory: address, bindingDelay: 1n, purpose: 2n, mapped: address.toUpperCase().replace("0X", "0x") };
    const expected = { code: "0xabcd", upgraded: false, implementationSlot: "0x00", implementationCode: "0x", token: address, owner: address, feeRecipient: address, factory: address, bindingDelay: 1n, purpose: 2n, vault: address };
    expect(deploymentCheck(read, expected)).toBe("ok");
    expect(deploymentCheck({ ...read, owner: "0x0000000000000000000000000000000000000001" }, expected)).toBe("identity");
  });
});
