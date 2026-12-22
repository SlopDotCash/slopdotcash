// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { defaultMinor } from "@repo/backend/client";
import { checkedRecord, pullRequestSubject, type FeeTerms } from "../src/screens/fee/record.ts";
import { publishedSolanaTerms } from "../src/wallets/fee/feeCalls.ts";

const terms: FeeTerms = { networks: [], feeWallet: "0xfee", burn: "0xburn", solana: publishedSolanaTerms };
const subject = pullRequestSubject("123456", 7);
const entry = {
  network: publishedSolanaTerms.network,
  contract: publishedSolanaTerms.programId,
  chainId: null,
  token: publishedSolanaTerms.token,
  keptTo: publishedSolanaTerms.keptTo,
  symbol: publishedSolanaTerms.symbol,
  decimals: publishedSolanaTerms.decimals,
  amount: defaultMinor,
  minimumAccepted: defaultMinor,
};
const body = (due: unknown) => ({
  item: subject!.item, due: [due], askedAt: "2026-12-22T04:45:00.000Z",
  schema: "slop-submission-fee-item-v1", repositoryId: "123456", pullNumber: 7, stableMinor: defaultMinor,
});

describe("Solana fee entry recording spelling", () => {
  it("shows a padded or capitalised Solana entry the same as an ordinary one", () => {
    expect(subject).toBeDefined();
    const padded = { ...entry, network: " Solana-Mainnet " };
    expect(checkedRecord(body(padded), subject!, terms, undefined))
      .toEqual(checkedRecord(body(entry), subject!, terms, undefined));
    expect(checkedRecord(body(entry), subject!, terms, undefined).shown.solana).not.toBeNull();
  });

  it("still reads an entry for a different token as not its own record", () => {
    const other = { ...entry, network: " Solana-Mainnet ", token: "1".repeat(32) };
    expect(checkedRecord(body(other), subject!, terms, undefined).record.ownRecord).toBe(false);
  });
});
