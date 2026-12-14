-- spec/backend/wallets.md, "Public reuse requires an explicit choice for the effective signed claim".
CREATE TABLE IF NOT EXISTS payment_wallet_public_reuse (
 id INTEGER PRIMARY KEY,
 claim_id TEXT NOT NULL REFERENCES payment_wallet_authorizations(claim_id),
 github_user_id TEXT NOT NULL,
 public_reuse INTEGER NOT NULL CHECK(public_reuse IN (0, 1)),
 recorded_at TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS payment_wallet_public_reuse_latest
 ON payment_wallet_public_reuse(claim_id, github_user_id, id DESC);
CREATE TRIGGER IF NOT EXISTS payment_wallet_public_reuse_current
BEFORE INSERT ON payment_wallet_public_reuse
WHEN NOT EXISTS (
 SELECT 1 FROM effective_payment_wallet_claims w
 JOIN payment_wallet_authorizations a ON a.claim_id = w.id AND a.github_user_id = w.github_user_id
 WHERE w.id = NEW.claim_id AND w.github_user_id = NEW.github_user_id AND w.source = 'd1_registry'
)
BEGIN SELECT RAISE(ABORT, 'public reuse requires an effective authorization'); END;
CREATE TRIGGER IF NOT EXISTS payment_wallet_public_reuse_no_update BEFORE UPDATE ON payment_wallet_public_reuse
BEGIN SELECT RAISE(ABORT, 'wallet reuse decisions are immutable'); END;
CREATE TRIGGER IF NOT EXISTS payment_wallet_public_reuse_no_delete BEFORE DELETE ON payment_wallet_public_reuse
BEGIN SELECT RAISE(ABORT, 'wallet reuse decisions are permanent'); END;
CREATE VIEW IF NOT EXISTS effective_payment_wallet_public_reuse AS
SELECT w.id AS claim_id, w.github_user_id, w.chain
FROM effective_payment_wallet_claims w
JOIN payment_wallet_authorizations a ON a.claim_id = w.id AND a.github_user_id = w.github_user_id
WHERE w.source = 'd1_registry' AND (
 SELECT r.public_reuse FROM payment_wallet_public_reuse r
 WHERE r.claim_id = w.id AND r.github_user_id = w.github_user_id
 ORDER BY r.id DESC LIMIT 1
) = 1;
