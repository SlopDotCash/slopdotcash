-- spec/backend/bindingConsent.md, "A Solana binding is one half-signed transaction per generation that only the wallet slot completes".
CREATE TABLE payment_solana_bind_submissions (
 obligation_id TEXT PRIMARY KEY REFERENCES payment_obligations(id),
 transaction_id TEXT NOT NULL CHECK(length(transaction_id) BETWEEN 1 AND 130),
 recorded_at TEXT NOT NULL
) STRICT;
