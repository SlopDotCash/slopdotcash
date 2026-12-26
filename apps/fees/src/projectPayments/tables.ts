// spec/fees/projectPayments.md, "The payment is written before anything is sent, and a deposit is in at most one that has not failed"; spec/fees/projectPayments.md, "What each person was paid is written once, by one function"
export const writes = ["project_payments", "project_payment_deposits", "payee_payments"] as const;
