// spec/slopbot/marketplace.md, "An older or tied purchase webhook cannot revive a cancelled plan"; spec/slopbot/marketplace.md, "A gate-only repository uses bounded submission fee settings and requires an active plan, active installation and no pool registration"

export const marketplaceWrites = [
  "slopbot_marketplace_accounts",
  "slopbot_marketplace_deliveries",
  "slopbot_gate_only_repositories",
] as const;
