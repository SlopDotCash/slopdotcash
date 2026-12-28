// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { decodeMessage } from "@repo/platform/chain/solanaWire";
import { describe, expect, it } from "vitest";
import { publishedSolanaTerms } from "../src/wallets/fee/feeCalls.ts";
import { rebuiltSolanaFeeDepositMessage, rebuiltSolanaFeeReclaimMessage, sameMessageBytes } from "../src/wallets/fee/solanaFeeHelpers.ts";

const terms = { programId: publishedSolanaTerms.programId ?? "", token: publishedSolanaTerms.token, amount: "2000000", keptTo: publishedSolanaTerms.keptTo };
const item = `0x${"ab".repeat(32)}`;
const wallet = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const nonce = "123456789";
const blockhash = "4St4KPBhaHZw29gEaqstU9TzYHRfXLq7aat932r1uzW7";
const cite = "(spec/frontend/feePages.md, \"A pay page offers a way to pay only from a record that equals the published terms\")";

describe("the Solana fee deposit message is rebuilt from the published terms before signing", () => {
  it(`rebuilds one deposit instruction for the published program, item, amount and kept-to ${cite}`, () => {
    const rebuilt = rebuiltSolanaFeeDepositMessage(terms, item, wallet, nonce, blockhash);
    expect(rebuilt).toBeDefined();
    const decoded = decodeMessage(rebuilt ?? new Uint8Array());
    expect(decoded.kind).toBe("decoded");
    if (decoded.kind !== "decoded") return;
    expect(decoded.value.recentBlockhash).toBe(blockhash);
    expect(decoded.value.accountKeys[0]).toBe(wallet);
    expect(decoded.value.instructions).toHaveLength(1);
    const instruction = decoded.value.instructions[0];
    expect(decoded.value.accountKeys[instruction?.programIndex ?? -1]).toBe(terms.programId);
    expect(instruction?.accounts).toHaveLength(9);
    const data = [...(instruction?.data ?? [])];
    expect(data).toHaveLength(88);
    expect(data.slice(0, 8)).toEqual([242, 35, 198, 137, 82, 225, 242, 182]);
    expect(data.slice(8, 40)).toEqual(Array.from({ length: 32 }, () => 0xab));
    expect(data.slice(40, 48)).toEqual([0x80, 0x84, 0x1e, 0, 0, 0, 0, 0]);
    expect(data.slice(80)).toEqual([0x15, 0xcd, 0x5b, 0x07, 0, 0, 0, 0]);
  });

  it(`refuses a prepared message whose amount, item, nonce, blockhash or kept-to differs ${cite}`, () => {
    const prepared = rebuiltSolanaFeeDepositMessage(terms, item, wallet, nonce, blockhash) ?? new Uint8Array();
    expect(sameMessageBytes(prepared, rebuiltSolanaFeeDepositMessage(terms, item, wallet, nonce, blockhash))).toBe(true);
    expect(sameMessageBytes(prepared, rebuiltSolanaFeeDepositMessage({ ...terms, amount: "3000000" }, item, wallet, nonce, blockhash))).toBe(false);
    expect(sameMessageBytes(prepared, rebuiltSolanaFeeDepositMessage(terms, `0x${"cd".repeat(32)}`, wallet, nonce, blockhash))).toBe(false);
    expect(sameMessageBytes(prepared, rebuiltSolanaFeeDepositMessage(terms, item, wallet, "987654321", blockhash))).toBe(false);
    expect(sameMessageBytes(prepared, rebuiltSolanaFeeDepositMessage(terms, item, wallet, nonce, wallet))).toBe(false);
    expect(sameMessageBytes(prepared, rebuiltSolanaFeeDepositMessage({ ...terms, keptTo: wallet }, item, wallet, nonce, blockhash))).toBe(false);
  });

  it(`rebuilds the reclaim message and refuses another deposit account ${cite}`, () => {
    const prepared = rebuiltSolanaFeeReclaimMessage(terms, wallet, blockhash, blockhash) ?? new Uint8Array();
    expect(prepared.length).toBeGreaterThan(0);
    expect(sameMessageBytes(prepared, rebuiltSolanaFeeReclaimMessage(terms, wallet, blockhash, blockhash))).toBe(true);
    expect(sameMessageBytes(prepared, rebuiltSolanaFeeReclaimMessage(terms, wallet, wallet, blockhash))).toBe(false);
  });

  it(`rebuilds nothing from an item or nonce that is not exact ${cite}`, () => {
    expect(rebuiltSolanaFeeDepositMessage(terms, "ab".repeat(32), wallet, nonce, blockhash)).toBeUndefined();
    expect(rebuiltSolanaFeeDepositMessage(terms, item, wallet, "18446744073709551616", blockhash)).toBeUndefined();
  });
});
