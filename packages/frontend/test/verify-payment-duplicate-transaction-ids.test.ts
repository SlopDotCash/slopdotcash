import { describe, expect, it } from "vitest";
import { type ActionSpec, actionFields } from "../src/screens/security/cases/actionSpec.ts";

const verify: ActionSpec = {
  title: "Verify payment",
  submit: "Verify payment",
  fields: [
    { name: "transactionIds", label: "Transaction IDs", kind: "textarea", placeholder: "One per line" },
    { name: "confirmation", label: "Pays this award", kind: "checkbox" },
  ],
};

describe("actionFields verify-payment", () => {
  it(`keeps each pasted transaction id once, in order (spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance")`, () => {
    expect(actionFields("verify-payment", verify, { transactionIds: "0xaaa 0xbbb\n0xaaa", confirmation: true })).toEqual({
      ok: true,
      fields: { transactionIds: ["0xaaa", "0xbbb"], confirmation: true },
    });
    expect(actionFields("verify-payment", verify, { transactionIds: "0xaaa\n0xbbb", confirmation: false })).toEqual({
      ok: true,
      fields: { transactionIds: ["0xaaa", "0xbbb"], confirmation: false },
    });
  });
});
