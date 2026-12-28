// spec/slopbot/cardGate.md, "The gate runs only on an enabled public repository with no Slop project"

export const cardWrites = [
  "card_repositories",
  "card_trusted",
  "card_asks",
  "card_rejections",
  "card_earnings",
  "card_earning_acceptances",
  "card_wallets", "card_wallet_changes",
  "card_deposits",
  "card_setup_actions",
] as const;
