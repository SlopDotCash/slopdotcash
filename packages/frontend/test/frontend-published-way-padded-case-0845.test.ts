// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { publishedWay, type FeeTerms } from "../src/wallets/fee/feeCalls.ts";

const contract = `0x${"2".repeat(40)}`;
const token = `0x${"1".repeat(40)}`;
const feeWallet = `0x${"3".repeat(40)}`;
const terms = {
  networks: [{ network: "base", chainId: 8453, contract, tokens: [{ address: token, kind: "StableToken", symbol: "USDC", decimals: 6 }] }],
  feeWallet,
  burn: `0x${"4".repeat(40)}`,
} as unknown as FeeTerms;
const entry = { network: "base", chainId: 8453, contract, token, symbol: "USDC", decimals: 6, amount: "5", minimumAccepted: "5", keptTo: feeWallet };

describe("published fee way recording spelling", () => {
  it("recognises a padded way with a capitalised network the same as an ordinary one", () => {
    const padded = { ...entry, network: " BASE ", contract: ` ${contract} `, token: ` ${token} `, symbol: " USDC ", amount: " 5 ", minimumAccepted: " 5 ", keptTo: ` ${feeWallet} ` };
    expect(publishedWay(terms, padded)).toEqual(publishedWay(terms, entry));
    expect(publishedWay(terms, entry)).toBeDefined();
  });

  it("still reads a way for a different contract as none", () => {
    expect(publishedWay(terms, { ...entry, contract: ` 0x${"9".repeat(40)} ` })).toBeUndefined();
  });
});
