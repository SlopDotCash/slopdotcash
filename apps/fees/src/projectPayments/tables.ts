// spec/operations/release.md, "Workers publish before the static site, each only when its own release variable is enabled"
export const writes = ["project_payments", "project_payment_deposits", "project_payment_alerts"] as const;
