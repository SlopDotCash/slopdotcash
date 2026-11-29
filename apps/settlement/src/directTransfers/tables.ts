// spec/settlement/directTransfers.md, "An identical import is a no-op and a contradicting one fails the whole import"
export const writes = ["payment_direct_transfers", "wallet_observations"] as const;
