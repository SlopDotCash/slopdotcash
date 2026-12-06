// spec/settlement/usdInvoices.md, "Each invoice moves strictly forward across Issued, PaidAwaitingFunding, VaultFunded, RefundRequested, Refunded or Voided"
export const writes = [
  "usd_invoices",
  "usd_invoice_events",
] as const;
