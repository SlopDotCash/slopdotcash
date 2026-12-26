// spec/backend/payoutHolds.md, "An account is held while any of its holds is not released, and an unread hold never pays"; spec/backend/payoutHolds.md, "A new copy replaces the old one only when it is whole and plausible"
export const writes = ["payout_holds", "payout_hold_releases", "payout_hold_alerts", "treasury_list", "treasury_list_wallets", "treasury_list_names"] as const;
