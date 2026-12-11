-- spec/settlement/prizeSigner.md, "Story: Sign a ready prize award list once".
CREATE TABLE prize_award_lists (
 id TEXT PRIMARY KEY,
 network TEXT NOT NULL CHECK(network IN ('base-mainnet', 'robinhood-mainnet')),
 vault TEXT NOT NULL CHECK(length(vault) = 42 AND vault = lower(vault)),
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

CREATE INDEX prize_award_lists_ready ON prize_award_lists (network, status, created_at);
