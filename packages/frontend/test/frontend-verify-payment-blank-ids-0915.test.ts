import { describe, expect, it } from "vitest";
import { type ActionSpec, actionFields } from "../src/screens/security/cases/actionSpec.ts";

const verifyPayment: ActionSpec = {
  title: "Verify payment",
  submit: "Verify payment",
  fields: [
    { name: "transactionIds", label: "Transaction IDs", kind: "textarea", placeholder: "One per line" },
    { name: "confirmation", label: "Pays this award", kind: "checkbox" },
  ],
};

describe("verify-payment transaction IDs", () => {
  it("refuses a blank transaction ID list instead of submitting an empty one", () => {
    expect(actionFields("verify-payment", verifyPayment, { transactionIds: "  \n ", confirmation: true })).toEqual({
      ok: false,
      message: "Enter the transaction ids.",
    });
    expect(actionFields("verify-payment", verifyPayment, { confirmation: true })).toEqual({
      ok: false,
      message: "Enter the transaction ids.",
    });
  });

  it("still splits supplied transaction IDs one per line", () => {
    expect(actionFields("verify-payment", verifyPayment, { transactionIds: "tx-1\ntx-2 tx-3", confirmation: false })).toEqual({
      ok: true,
      fields: { transactionIds: ["tx-1", "tx-2", "tx-3"], confirmation: false },
    });
  });
});
