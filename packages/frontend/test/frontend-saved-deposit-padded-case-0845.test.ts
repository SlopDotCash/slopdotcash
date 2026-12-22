// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { defaultMinor } from "@repo/backend/client";
import { savedDepositOf, type FeeTerms } from "../src/wallets/fee/feeCalls.ts";

const contract = `0x${"2".repeat(40)}`;
const token = `0x${"1".repeat(40)}`;
const feeWallet = `0x${"3".repeat(40)}`;
const terms = {
  networks: [{ network: "base", chainId: 8453, contract, tokens: [{ address: token, kind: "StableToken", symbol: "USDC", decimals: 6 }] }],
  feeWallet,
  burn: `0x${"4".repeat(40)}`,
} as unknown as FeeTerms;
const wallet = `0x${"5".repeat(40)}`;
const transaction = `0x${"b".repeat(64)}`;
const saved = {
  wallet,
  step: "send",
  transaction,
  way: { network: "base", chainId: 8453, contract, token, symbol: "USDC", decimals: 6, amount: defaultMinor, minimumAccepted: defaultMinor, keptTo: feeWallet },
};
const padded = {
  wallet: ` ${wallet} `,
  step: " SEND ",
  transaction: ` ${transaction} `,
  way: { ...saved.way, network: " BASE ", contract: ` ${contract} `, token: ` ${token} `, symbol: " USDC ", amount: ` ${defaultMinor} `, minimumAccepted: ` ${defaultMinor} `, keptTo: ` ${feeWallet} ` },
};

describe("saved deposit recording spelling", () => {
  it("reads back a padded saved deposit the same as an ordinary one", () => {
    expect(savedDepositOf(JSON.stringify(padded), terms)).toEqual(savedDepositOf(JSON.stringify(saved), terms));
    expect(savedDepositOf(JSON.stringify(saved), terms)).toBeDefined();
  });

  it("still reads a deposit saved at an unknown step as none", () => {
    expect(savedDepositOf(JSON.stringify({ ...padded, step: " bogus " }), terms)).toBeUndefined();
  });
});
