// spec/frontend/feePages.md, "Story: Pay a refundable deposit for a pull request or a private report from any wallet"
import { describe, expect, it } from "vitest";
import { solanaConfirmDisabled } from "../src/screens/fee/SubmissionFeePaySolana.tsx";

describe("solana fee confirm", () => {
  it("stays disabled once a transaction was sent, whatever its finality", () => {
    expect(solanaConfirmDisabled(null)).toBe(false);
    expect(solanaConfirmDisabled("5xSignature")).toBe(true);
  });
});
