// spec/settlement/reviewFund.md, "Story: Pay a flat fee for each qualifying review decision"
import { describe, expect, it } from "vitest";
import { computeReceiptSha256, parseDecisionReceipt, parseProjectReviewFunds, verifyDecisionReceipt } from "../src/kernels/reviewFundReport.ts";

const fund = {
  fundId: "fund-a", projectId: "alpha", sponsorName: "Sponsor", network: "base-mainnet", chain: "base",
  vault: `0x${"a".repeat(40)}`, assetAddress: `0x${"b".repeat(40)}`, assetDecimals: 6, createdAt: "2026-11-01T00:00:00.000Z",
};
const receipt = {
  sequence: 1, repository: "alpha/repo", pullNumber: 7, outcome: "merged" as const,
  decidedAt: "2026-12-10T00:00:00.000Z", authorLogin: "Alice", deciderGithubId: "123", deciderLogin: "Bob",
  status: "paid" as const, amountBase: "500", receiptSha256: "",
};
receipt.receiptSha256 = computeReceiptSha256(fund, "2026-12", receipt);
const payload = { schemaVersion: "1" as const, fund, period: "2026-12", reportSha256: "ab".repeat(32), receipt };

describe("review receipt recording spelling", () => {
  it("names a padded review receipt the same as an ordinary one", () => {
    const padded = {
      schemaVersion: " 1 ",
      fund: { ...fund, fundId: " FUND-A ", projectId: " ALPHA ", network: " BASE-MAINNET ", chain: " BASE " },
      period: " 2026-12 ",
      reportSha256: ` ${"AB".repeat(32)} `,
      receipt: {
        ...receipt, repository: " alpha/repo ", outcome: " Merged ", authorLogin: " Alice ",
        deciderGithubId: " 123 ", deciderLogin: " Bob ", status: " PAID ", amountBase: " 500 ",
        receiptSha256: ` ${receipt.receiptSha256.toUpperCase()} `,
      },
    };
    const parsed = parseDecisionReceipt(padded);
    expect(verifyDecisionReceipt(parsed, { projectId: " Alpha ", fundId: " Fund-A ", period: " 2026-12 ", sequence: 1 }).ok).toBe(true);
    expect(verifyDecisionReceipt(padded as never).ok).toBe(true);
    expect(parseProjectReviewFunds(
      { schemaVersion: " 1 ", projectId: " ALPHA ", funds: [{ fund: padded.fund, currentTerms: null, months: [] }] },
      { projectId: " Alpha " },
    ).projectId).toBe("alpha");
  });

  it("still names an ordinary review receipt as before", () => {
    expect(verifyDecisionReceipt(payload).ok).toBe(true);
    expect(verifyDecisionReceipt({ ...payload, receipt: { ...receipt, deciderLogin: "alice" } }).ok).toBe(false);
    expect(verifyDecisionReceipt({ ...payload, receipt: { ...receipt, amountBase: "0" } }).ok).toBe(false);
  });
});
