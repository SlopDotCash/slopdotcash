// spec/operations/release.md, "Workers publish before the static site, each only when its own release variable is enabled"
export const writes = ["payout_holds", "payout_hold_releases", "payout_hold_alerts", "payout_hold_reads", "payout_withdrawals_stuck", "treasury_list", "treasury_list_refused", "treasury_list_wallets", "treasury_list_names"] as const;
