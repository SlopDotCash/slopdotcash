// spec/fees/projectPayments.md, "The payment is written before anything is sent, and a deposit is in at most one that has not failed"; spec/fees/projectPayments.md, "An administrator is told when a payment needs a person"
export const writes = ["project_payments", "project_payment_deposits", "project_payment_alerts"] as const;
