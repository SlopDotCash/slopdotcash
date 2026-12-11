-- spec/settlement/prizePots.md, "A pot pays in the network's stablecoin, or in a project token the registrar allows, within whole-token bounds".
CREATE TABLE prize_award_lists_0247_copy AS SELECT * FROM prize_award_lists;
DROP INDEX prize_award_lists_ready;
DROP TABLE prize_award_lists;
CREATE TABLE prize_award_lists (
 id TEXT PRIMARY KEY,
 network TEXT NOT NULL CHECK(network IN ('base-mainnet', 'robinhood-mainnet', 'solana-mainnet')),
 vault TEXT NOT NULL CHECK((network != 'solana-mainnet' AND length(vault) = 42 AND vault = lower(vault)) OR (network = 'solana-mainnet' AND length(vault) BETWEEN 32 AND 44)),
 kind TEXT NOT NULL CHECK(kind IN ('split', 'picks')),
 sequence INTEGER NOT NULL CHECK(sequence > 0),
 entries TEXT NOT NULL,
 excluded_actor_ids TEXT NOT NULL DEFAULT '[]',
 total TEXT NOT NULL,
 count INTEGER NOT NULL CHECK(count > 0),
 status TEXT NOT NULL CHECK(status IN ('ready', 'signed', 'refused')),
 refusal TEXT,
 attestation TEXT,
 signer TEXT,
 signed_at TEXT,
 created_at TEXT NOT NULL,
 UNIQUE (network, vault, kind, sequence)
) STRICT;
INSERT INTO prize_award_lists (id, network, vault, kind, sequence, entries, excluded_actor_ids, total, count, status, refusal, attestation, signer, signed_at, created_at)
SELECT id, network, vault, kind, sequence, entries, excluded_actor_ids, total, count, status, refusal, attestation, signer, signed_at, created_at FROM prize_award_lists_0247_copy;
DROP TABLE prize_award_lists_0247_copy;
CREATE INDEX prize_award_lists_ready ON prize_award_lists (network, status, created_at);
CREATE TABLE prize_pots_0247_copy AS SELECT * FROM prize_pots;
DROP TABLE prize_pots;
CREATE TABLE prize_pots (
 id TEXT PRIMARY KEY,
 request_key TEXT UNIQUE NOT NULL,
 sponsor_github_id INTEGER NOT NULL,
 sponsor_login TEXT NOT NULL,
 excluded_logins TEXT NOT NULL DEFAULT '[]',
 excluded_actor_ids TEXT NOT NULL DEFAULT '[]',
 title TEXT,
 description TEXT,
 repositories TEXT NOT NULL,
 network TEXT CHECK (network IN ('base-mainnet', 'robinhood-mainnet', 'solana-mainnet')),
 token TEXT NOT NULL,
 rule TEXT CHECK (rule IN ('split', 'picks')),
 stated_amount TEXT NOT NULL,
 window_start INTEGER NOT NULL,
 window_end INTEGER NOT NULL,
 payout_deadline INTEGER NOT NULL,
 prize_id TEXT NOT NULL,
 creation_tx TEXT,
 vault TEXT UNIQUE,
 owner TEXT,
 deployment TEXT,
 status TEXT CHECK (status IN ('draft', 'sent', 'registered')) NOT NULL,
 created_at TEXT NOT NULL,
 registered_at TEXT,
 creation_sent_at INTEGER
) STRICT;
INSERT INTO prize_pots (id, request_key, sponsor_github_id, sponsor_login, excluded_logins, excluded_actor_ids, title, description, repositories, network, token, rule, stated_amount, window_start, window_end, payout_deadline, prize_id, creation_tx, vault, owner, deployment, status, created_at, registered_at, creation_sent_at)
SELECT id, request_key, sponsor_github_id, sponsor_login, excluded_logins, excluded_actor_ids, title, description, repositories, network, token, rule, stated_amount, window_start, window_end, payout_deadline, prize_id, creation_tx, vault, owner, deployment, status, created_at, registered_at, creation_sent_at FROM prize_pots_0247_copy;
DROP TABLE prize_pots_0247_copy;
