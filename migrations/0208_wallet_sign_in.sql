-- spec/backend/walletSignIn.md, "A sign-in challenge names one wallet, lasts five minutes and is used at most once"; spec/backend/walletSignIn.md, "A signed challenge opens a wallet session only for the one open, non-team account that authorized that wallet and allows wallet sign-in"; spec/backend/walletSignIn.md, "Wallet sign-in starts on; turning it on needs a GitHub session; turning it off works from either session and ends every wallet session"
CREATE TABLE wallet_sign_in_challenges (
 id TEXT PRIMARY KEY CHECK (length(id) = 32),
 family TEXT NOT NULL CHECK (family IN ('evm', 'solana')),
 address TEXT NOT NULL CHECK (length(address) BETWEEN 32 AND 44),
 message TEXT NOT NULL CHECK (length(message) BETWEEN 1 AND 1024),
 expires_at TEXT NOT NULL,
 used_at TEXT
) STRICT;
CREATE TABLE wallet_sessions (
 token_hash TEXT PRIMARY KEY CHECK (length(token_hash) = 64),
 actor_id TEXT NOT NULL REFERENCES points_members(actor_id),
 address TEXT NOT NULL,
 challenge_id TEXT NOT NULL UNIQUE,
 expires_at TEXT NOT NULL
) STRICT;
CREATE INDEX wallet_sessions_actor ON wallet_sessions(actor_id);
CREATE TABLE wallet_sign_in_off (
 actor_id TEXT PRIMARY KEY REFERENCES points_members(actor_id),
 turned_off_at TEXT NOT NULL,
 turned_off_by TEXT NOT NULL CHECK (turned_off_by IN ('member', 'administrator'))
) STRICT;
