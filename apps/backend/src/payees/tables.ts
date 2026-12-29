// spec/operations/release.md, "Workers publish before the static site, each only when its own release variable is enabled"
export const writes = ["payee_payments", "payee_tax_alerts"] as const;
