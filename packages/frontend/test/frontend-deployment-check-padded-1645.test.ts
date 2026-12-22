// spec/frontend/batchedDeposit.md, "Capabilities that require a wallet upgrade use the separate-signature path"
import { describe, expect, it } from "vitest";
import { deploymentCheck } from "../src/wallets/owner/ownerDecisions.ts";

const read = (pad: (value: string) => string) => ({
  code: pad("0xabc"), slotValid: true, slotZero: false, slot: pad("0xdef"),
  implementationCode: pad("0x123"), token: pad("0xaaa"), owner: pad("0xbbb"),
  feeRecipient: pad("0xccc"), factory: pad("0xddd"), bindingDelay: 1n, purpose: 2n,
  mapped: pad("0xeee"),
});
const expected = {
  code: "0xabc", upgraded: true, implementationSlot: "0xdef",
  implementationCode: "0x123", token: "0xaaa", owner: "0xbbb",
  feeRecipient: "0xccc", factory: "0xddd", bindingDelay: 1n, purpose: 2n,
  vault: "0xeee",
};
const padded = (value: string) => ` ${value.toUpperCase()} `;
const plain = (value: string) => value;

describe("deployment check recording spelling", () => {
  it("checks a padded deployment the same as an ordinary one", () => {
    expect(deploymentCheck(read(padded), expected)).toBe("ok");
    expect(deploymentCheck(read(plain), expected)).toBe("ok");
    expect(deploymentCheck({ ...read(plain), owner: " 0x999 " }, expected)).toBe("identity");
    expect(deploymentCheck({ ...read(plain), mapped: " 0x999 " }, expected)).toBe("factory");
    expect(deploymentCheck({ ...read(plain), code: " 0x999 " }, expected)).toBe("code");
  });
});
