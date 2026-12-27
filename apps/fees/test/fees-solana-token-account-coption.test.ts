// spec/fees/submissionFeeDeposits.md, "A deposit pays its pull request only when it meets every term, and only one deposit pays it"
import { base58Decode } from "@repo/platform/chain/solana";
import { assert, describe, it } from "@effect/vitest";
import {
  SOLANA_SUBMISSION_FEE_KEPT_TO,
  SOLANA_SUBMISSION_FEE_MINT,
  tokenAccountBalance,
} from "../src/submissionFee/solanaProgram.ts";

function account(): Uint8Array {
  const bytes = new Uint8Array(165);
  bytes.set(base58Decode(SOLANA_SUBMISSION_FEE_MINT) ?? new Uint8Array(), 0);
  bytes.set(base58Decode(SOLANA_SUBMISSION_FEE_KEPT_TO) ?? new Uint8Array(), 32);
  new DataView(bytes.buffer).setBigUint64(64, 1_000_000n, true);
  bytes[108] = 1;
  return bytes;
}

describe("tokenAccountBalance SPL COption tags", () => {
  it(`refuses a token account whose delegate, isNative or closeAuthority tag the token program cannot unpack (spec/fees/submissionFeeDeposits.md, "A deposit pays its pull request only when it meets every term, and only one deposit pays it")`, () => {
    const balance = (bytes: Uint8Array) =>
      tokenAccountBalance(bytes, SOLANA_SUBMISSION_FEE_MINT, SOLANA_SUBMISSION_FEE_KEPT_TO);
    assert.strictEqual(balance(account()), 1_000_000n);
    const delegated = account();
    delegated[72] = 1;
    assert.strictEqual(balance(delegated), 1_000_000n);
    for (const at of [72, 109, 129]) {
      const badTag = account();
      badTag[at] = 2;
      assert.strictEqual(balance(badTag), undefined);
      const wideTag = account();
      wideTag[at + 1] = 1;
      assert.strictEqual(balance(wideTag), undefined);
    }
  });
});
