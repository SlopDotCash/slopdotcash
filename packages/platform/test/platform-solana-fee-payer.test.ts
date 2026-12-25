import { describe, expect, it } from "vitest";
import { type Blockhash, SYSTEM_PROGRAM, decodeMessage, decodeTransaction, encodeMessage, encodeTransaction } from "../src/chain/solanaWire.ts";

// Legacy message: header, one account key, blockhash, no instructions.
function messageBytes(requiredSignatures: number, readonlySigned: number): Uint8Array {
  return Uint8Array.of(requiredSignatures, readonlySigned, 0, 1, ...new Uint8Array(64), 0);
}

function message(requiredSignatures: number, readonlySigned: number) {
  return {
    version: "legacy",
    header: { requiredSignatures, readonlySigned, readonlyUnsigned: 0 },
    accountKeys: [SYSTEM_PROGRAM],
    recentBlockhash: SYSTEM_PROGRAM as unknown as Blockhash,
    instructions: [],
  } as const;
}

describe("Solana message signer header", () => {
  it("refuses a missing or readonly fee payer on decode and encode, like the fees wire parser", () => {
    // No required signer at all: there is no fee payer.
    expect(decodeMessage(messageBytes(0, 0))).toEqual({ kind: "malformed", issue: "invalidSignerHeader" });
    expect(decodeTransaction(Uint8Array.of(0, ...messageBytes(0, 0)))).toEqual({ kind: "malformed", issue: "invalidSignerHeader" });
    expect(encodeMessage(message(0, 0))).toBeUndefined();
    expect(encodeTransaction({ signatures: [], message: message(0, 0) })).toBeUndefined();

    // The only required signer is readonly, so the fee payer cannot pay.
    expect(decodeMessage(messageBytes(1, 1))).toEqual({ kind: "malformed", issue: "invalidSignerHeader" });
    expect(decodeTransaction(Uint8Array.of(1, ...new Uint8Array(64), ...messageBytes(1, 1)))).toEqual({
      kind: "malformed",
      issue: "invalidSignerHeader",
    });
    expect(encodeMessage(message(1, 1))).toBeUndefined();
    expect(encodeTransaction({ signatures: [new Uint8Array(64)], message: message(1, 1) })).toBeUndefined();

    // A writable fee payer with no readonly signers still decodes and encodes.
    expect(decodeMessage(messageBytes(1, 0)).kind).toBe("decoded");
    expect(encodeMessage(message(1, 0))).toEqual(messageBytes(1, 0));
  });
});
