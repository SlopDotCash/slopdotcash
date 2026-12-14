// spec/settlement/usdInvoices.md, "Story: Record off-chain USD invoices, funding gaps, vault links and refunds"
import { describe, expect, test } from "vitest";
import { invoiceActionName, invoiceStatusName } from "../src/commands/usdInvoice.ts";

const citation = `spec/settlement/usdInvoices.md, "Story: Record off-chain USD invoices, funding gaps, vault links and refunds"`;

describe("invoiceActionName", () => {
  test(`reads the USD invoice command and status in any case (${citation})`, () => {
    expect(["list", " LIST ", "Record-Payment", "VOID", "unknown", undefined].map((value) => invoiceActionName(value))).toEqual(["list", "list", "record-payment", "void", undefined, undefined]);
    expect(["issued", " Vault_Funded ", "REFUNDED", "unknown"].map((value) => invoiceStatusName(value))).toEqual(["issued", "vault_funded", "refunded", undefined]);
  });
});
