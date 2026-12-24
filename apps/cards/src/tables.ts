// spec/cards/charges.md, "Off is inert, record writes only a note, and a key works only in its own mode"

export const writes = ["card_holders", "card_charges", "card_consents", "card_refunds", "card_alerts", "card_sends", "card_locks", "card_clears", "card_shares"] as const;
