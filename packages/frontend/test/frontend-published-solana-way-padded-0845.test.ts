// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { defaultMinor } from "@repo/backend/client";
import { publishedSolanaTerms, publishedSolanaWay, type FeeTerms } from "../src/wallets/fee/feeCalls.ts";

const terms: FeeTerms = { networks: [], feeWallet: "0xfee", burn: "0xburn", solana: publishedSolanaTerms };
const padded: FeeTerms = {
  ...terms,
  solana: {
    ...publishedSolanaTerms,
    network: ` ${publishedSolanaTerms.network.toUpperCase()} `,
    programId: ` ${publishedSolanaTerms.programId} `,
    token: ` ${publishedSolanaTerms.token} `,
    symbol: ` ${publishedSolanaTerms.symbol} `,
    keptTo: ` ${publishedSolanaTerms.keptTo} `,
  },
};

describe("published Solana way recording spelling", () => {
  it("offers the same way for padded terms and a padded amount as for ordinary ones", () => {
    expect(publishedSolanaWay(padded, ` ${defaultMinor} `)).toEqual(publishedSolanaWay(terms, defaultMinor));
    expect(publishedSolanaWay(terms, defaultMinor)).not.toBeNull();
  });

  it("still offers no way when the token is not an address", () => {
    expect(publishedSolanaWay({ ...terms, solana: { ...publishedSolanaTerms, token: " not-an-address " } }, defaultMinor)).toBeNull();
    expect(publishedSolanaWay(terms, " not-an-amount ")).toBeNull();
  });
});
