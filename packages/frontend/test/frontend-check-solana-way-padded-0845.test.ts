// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { defaultMinor } from "@repo/backend/client";
import { checkSolanaWay, publishedSolanaTerms, type FeeTerms } from "../src/wallets/fee/feeCalls.ts";

const terms: FeeTerms = { networks: [], feeWallet: "0xfee", burn: "0xburn", solana: publishedSolanaTerms };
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
const padded = Object.fromEntries(Object.entries(entry).map(([key, value]) => [key, typeof value === "string" ? ` ${value} ` : value]));

describe("Solana way check recording spelling", () => {
  it("checks a padded way the same as an ordinary one", () => {
    expect(checkSolanaWay(terms, padded, ` ${defaultMinor} `)).toEqual(checkSolanaWay(terms, entry, defaultMinor));
    expect(checkSolanaWay(terms, entry, defaultMinor)).not.toBe("invalid");
  });

  it("still checks a way for a different token as invalid", () => {
    expect(checkSolanaWay(terms, { ...padded, token: ` ${"1".repeat(32)} ` }, defaultMinor)).toBe("invalid");
  });
});
