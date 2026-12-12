// spec/backend/wallets.md, "Claim and proof history remains bound to one partition"; spec/backend/wallets.md, "The effective claim and held deliveries follow the authorized claim"; spec/backend/wallets.md, "Public reuse requires an explicit choice for the effective signed claim"
export const writes = [
  "wallet_claims",
  "payment_wallet_challenges",
  "payment_wallet_proposals",
  "payment_wallet_authorizations",
  "payment_wallet_public_reuse",
  "wallet_possession_challenges",
  "wallet_possession_attestations",
] as const;
