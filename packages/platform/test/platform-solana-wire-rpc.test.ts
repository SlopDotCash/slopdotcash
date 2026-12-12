import { describe, expect, it } from "vitest";
import {
  type Blockhash,
  SYSTEM_PROGRAM,
  base64Encode,
  encodeTransaction,
  signatureOf,
  transactionFromRpc,
} from "../src/chain/solanaWire.ts";

const signatureBytes = new Uint8Array(64).fill(7);
const signature = signatureOf(signatureBytes);
if (signature === undefined) throw new Error("signature fixture");

function reply(meta: Record<string, unknown>) {
  const wire = encodeTransaction({
    signatures: [signatureBytes],
    message: {
      version: 0,
      header: { requiredSignatures: 1, readonlySigned: 0, readonlyUnsigned: 0 },
      accountKeys: [SYSTEM_PROGRAM],
      recentBlockhash: SYSTEM_PROGRAM as unknown as Blockhash,
      instructions: [{ programIndex: 0, accounts: [0], data: new Uint8Array() }],
      lookups: [{ table: SYSTEM_PROGRAM, writableIndexes: [0], readonlyIndexes: [] }],
    },
  });
  if (wire === undefined) throw new Error("wire fixture");
  return {
    slot: 1,
    transaction: [base64Encode(wire), "base64"],
    meta: { err: null, fee: 5000, preBalances: [10, 20], postBalances: [9, 21], loadedAddresses: { writable: [SYSTEM_PROGRAM], readonly: [] }, ...meta },
  };
}

describe("transactionFromRpc metadata", () => {
  it('refuses RPC metadata that contradicts the decoded transaction (spec/settlement/solanaScan.md, "Stale or partial work leaves the authoritative prefix intact")', () => {
    expect(transactionFromRpc(reply({}), signature).kind).toBe("decoded");
    const token = (accountIndex: number, decimals: number) => [{ accountIndex, mint: SYSTEM_PROGRAM, uiTokenAmount: { amount: "1", decimals } }];
    for (const meta of [
      { loadedAddresses: { writable: [], readonly: [] } },
      { loadedAddresses: { writable: [SYSTEM_PROGRAM], readonly: [SYSTEM_PROGRAM] } },
      { preBalances: [10] },
      { postBalances: [9, 21, 22] },
      { preTokenBalances: token(2, 6) },
      { postTokenBalances: token(1, 1000) },
      { innerInstructions: [{ index: 1, instructions: [] }] },
      { preTokenBalances: [...token(1, 6), ...token(1, 6)] },
    ]) {
      expect(transactionFromRpc(reply(meta), signature).kind).toBe("malformed");
    }
    expect(transactionFromRpc(reply({ preTokenBalances: token(1, 255) }), signature).kind).toBe("decoded");
    expect(transactionFromRpc(reply({ innerInstructions: [{ index: 0, instructions: [] }] }), signature).kind).toBe("decoded");
  });
});
