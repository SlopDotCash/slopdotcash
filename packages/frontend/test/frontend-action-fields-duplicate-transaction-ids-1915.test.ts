import { describe, expect, it } from "vitest";
import { actionFields } from "../src/screens/security/cases/actionSpec.ts";

const spec = {
  title: "Verify payment",
  submit: "Verify payment",
  fields: [
    { name: "transactionIds", label: "Transaction IDs", kind: "textarea" },
    { name: "confirmation", label: "Pays this award", kind: "checkbox" },
  ],
} as const;

describe("actionFields", () => {
  it("submits a pasted transaction id only once", () => {
    expect(actionFields("verify-payment", spec, { transactionIds: "tx1 tx2 tx1\ntx2", confirmation: true })).toEqual({
      ok: true,
      fields: { transactionIds: ["tx1", "tx2"], confirmation: true },
    });
  });
  it("keeps ordinary distinct ids in order", () => {
    expect(actionFields("verify-payment", spec, { transactionIds: "tx2 tx1", confirmation: true })).toEqual({
      ok: true,
      fields: { transactionIds: ["tx2", "tx1"], confirmation: true },
    });
  });
});
