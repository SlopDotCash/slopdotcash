// spec/backend/bindingConsent.md, "Authorization stores a consent the attester can still submit and never edits an earlier one"; spec/backend/bindingConsent.md, "A Solana binding is one half-signed transaction per generation that only the wallet slot completes"
export const writes = ["payment_binding_authorizations", "payment_solana_bind_submissions"] as const;
