// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { checkedRecord, reportSubject, type FeeTerms } from "../src/screens/fee/record.ts";

const contract = `0x${"2".repeat(40)}`;
const token = `0x${"1".repeat(40)}`;
const feeWallet = `0x${"3".repeat(40)}`;
const terms = {
  networks: [{ network: "base", chainId: 8453, contract, tokens: [{ address: token, kind: "StableToken", symbol: "USDC", decimals: 6 }] }],
  feeWallet,
  burn: `0x${"4".repeat(40)}`,
} as unknown as FeeTerms;
const subject = reportSubject("sc_12345678");
const entry = { network: "base", chainId: 8453, contract, token, symbol: "USDC", decimals: 6, amount: "5", minimumAccepted: "5", keptTo: feeWallet };
const body = (due: unknown) => ({
  item: subject!.item, due: [due], askedAt: "2026-12-22T03:15:00.000Z",
  schema: "slop-report-deposit-v1", caseId: "sc_12345678",
});

describe("listed fee way recording spelling", () => {
  it("offers a padded listed way the same as an ordinary one", () => {
    expect(subject).toBeDefined();
    const padded = { ...entry, network: " BASE ", contract: ` ${contract} `, token: ` ${token} `, symbol: " USDC ", amount: " 5 ", minimumAccepted: " 5 ", keptTo: ` ${feeWallet} ` };
    expect(checkedRecord(body(padded), subject!, terms, undefined).shown.due)
      .toEqual(checkedRecord(body(entry), subject!, terms, undefined).shown.due);
    expect(checkedRecord(body(entry), subject!, terms, undefined).shown.due).toHaveLength(1);
  });

  it("still offers no way for a different contract", () => {
    expect(checkedRecord(body({ ...entry, contract: ` 0x${"9".repeat(40)} ` }), subject!, terms, undefined).shown.due).toEqual([]);
  });
});
