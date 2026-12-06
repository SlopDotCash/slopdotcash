// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { chainFinal } from "../src/release/record/receipts.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

describe("Release receipt Solana transaction signature byte-length validation", () => {
  it(`rejects non-64-byte Solana transaction signatures before calling RPC (${citation})`, async () => {
    let calls = 0;
    const rpcCall = () => {
      calls += 1;
      return Promise.resolve({ value: [{ err: null, confirmationStatus: "finalized" }] });
    };
    for (const badSignature of ["2".repeat(64), "2".repeat(80), "z".repeat(88), "z".repeat(90), "1".repeat(65)]) {
      expect(await chainFinal(rpcCall, "solana-mainnet", badSignature)).toBe(false);
    }
    expect(calls).toBe(0);
  });

  it(`accepts exact 64-byte Solana signatures and queries finality (${citation})`, async () => {
    for (const validSignature of ["5".repeat(88), "1".repeat(64)]) {
      const seen: Array<readonly [string, ReadonlyArray<unknown>]> = [];
      const rpcCall = (_url: string, method: string, params: ReadonlyArray<unknown>) => {
        seen.push([method, params]);
        return Promise.resolve({ value: [{ err: null, confirmationStatus: "finalized" }] });
      };
      expect(await chainFinal(rpcCall, "solana-mainnet", validSignature)).toBe(true);
      expect(seen).toEqual([["getSignatureStatuses", [[validSignature], { searchTransactionHistory: true }]]]);
    }
  });
});
