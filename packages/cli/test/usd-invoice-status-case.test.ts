// spec/settlement/usdInvoices.md, "Story: Record off-chain USD invoices, funding gaps, vault links and refunds"
import { describe, expect, it } from "vitest";
import { invoiceStatusOf } from "../src/commands/usdInvoice.ts";

describe("invoiceStatusOf", () => {
  it('reads an invoice status in any letter case (spec/settlement/usdInvoices.md, "Story: Record off-chain USD invoices, funding gaps, vault links and refunds")', () => {
    expect(["issued", "ISSUED", " Paid_Awaiting_Funding ", "refunded", "unknown", ""].map((text) => invoiceStatusOf(text) ?? null)).toEqual(["issued", "issued", "paid_awaiting_funding", "refunded", null, null]);
  });
});
