// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { checkedRecord, reportSubject } from "../src/screens/fee/record.ts";
import { publishedTerms } from "../src/wallets/fee/feeCalls.ts";

const subject = reportSubject("sc_12345678");
const paid = {
  at: "2026-12-22T03:15:00.000Z",
  network: "solana-mainnet",
  depositId: "42",
  token: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  amount: "2000000",
  transaction: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  finalized: true,
};
const body = (payment: unknown) => ({
  item: subject!.item, due: [], askedAt: "2026-12-22T03:15:00.000Z",
  schema: "slop-report-deposit-v1", caseId: "sc_12345678", paid: payment,
});

describe("fee payment recording spelling", () => {
  it("shows a padded payment the same as an ordinary one", () => {
    expect(subject).toBeDefined();
    const padded = Object.fromEntries(Object.entries(paid).map(([key, value]) => [key, typeof value === "string" ? ` ${value} ` : value]));
    expect(checkedRecord(body(padded), subject!, publishedTerms, undefined).shown.paid)
      .toEqual(checkedRecord(body(paid), subject!, publishedTerms, undefined).shown.paid);
    expect(checkedRecord(body(paid), subject!, publishedTerms, undefined).shown.paid).not.toBeNull();
  });

  it("still shows no payment for an amount of zero", () => {
    expect(checkedRecord(body({ ...paid, amount: " 0 " }), subject!, publishedTerms, undefined).shown.paid).toBeNull();
  });
});
