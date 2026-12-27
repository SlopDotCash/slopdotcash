// spec/fees/projectPayments.md, "What each person was paid is written once, by one function"; spec/backend/taxForms.md, "An administrator is told once a day that a payment waits for a tax form"
export const writes = ["payee_payments", "payee_tax_alerts"] as const;
