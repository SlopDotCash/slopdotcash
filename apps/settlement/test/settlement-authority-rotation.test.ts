// spec/settlement/bindingAuthority.md, "Only the current authority binds, for the current version and before expiry, with the wallet's own signature"
import { describe, expect, it } from "vitest";
import { decodeAuthorityRotation } from "../src/chain/evm/abi.ts";

const word = (value: bigint) => `0x${value.toString(16).padStart(64, "0")}`;
const A = 0x1111111111111111111111111111111111111111n;
const B = 0x2222222222222222222222222222222222222222n;
const address = (value: bigint) => `0x${value.toString(16).padStart(40, "0")}`;
const answers = (current: bigint, pending: bigint, effectiveAt: bigint) => ({
  identityAuthority: word(current),
  pendingIdentityAuthority: word(pending),
  identityAuthorityEffectiveAt: word(effectiveAt),
});

describe("authority rotation state", () => {
  it("decodes the states the factory can hold", () => {
    expect(decodeAuthorityRotation(answers(A, 0n, 0n))).toEqual({ identityAuthority: address(A), pending: undefined });
    expect(decodeAuthorityRotation(answers(A, B, 123n))).toEqual({
      identityAuthority: address(A),
      pending: { authority: address(B), effectiveAt: 123n },
    });
  });

  it("refuses rotation states the factory cannot hold", () => {
    expect(decodeAuthorityRotation(answers(0n, 0n, 0n))).toBeUndefined();
    expect(decodeAuthorityRotation(answers(A, A, 123n))).toBeUndefined();
    expect(decodeAuthorityRotation(answers(A, B, 0n))).toBeUndefined();
    expect(decodeAuthorityRotation(answers(A, 0n, 123n))).toBeUndefined();
  });
});
