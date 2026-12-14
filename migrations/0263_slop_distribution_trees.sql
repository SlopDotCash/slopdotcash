-- spec/settlement/slopDistribution.md, "A tree pins only finalized payable wallets, provisionally in dry run and for the distributor's lifetime once live"; spec/settlement/slopDistribution.md, "The independent watcher runs apart from every key holder"
CREATE TABLE slop_distribution_trees (
 id INTEGER PRIMARY KEY CHECK(id > 0),
 period TEXT NOT NULL CHECK(length(period)=7 AND period GLOB '[0-9][0-9][0-9][0-9]-[01][0-9]'),
 live INTEGER NOT NULL CHECK(live IN (0,1)),
 network TEXT NOT NULL CHECK(network IN ('robinhood-mainnet','robinhood-testnet')),
 merkle_root TEXT NOT NULL CHECK(length(merkle_root)=66 AND merkle_root GLOB '0x*' AND substr(merkle_root,3) NOT GLOB '*[^0-9a-f]*'),
 total_base TEXT NOT NULL CHECK(length(total_base) BETWEEN 1 AND 78 AND total_base NOT GLOB '*[^0-9]*'),
 entries TEXT NOT NULL CHECK(json_valid(entries) AND json_type(entries)='array'),
 digest TEXT NOT NULL CHECK(length(digest)=64 AND digest NOT GLOB '*[^0-9a-f]*'),
 finalized_block INTEGER NOT NULL CHECK(finalized_block > 0),
 body TEXT NOT NULL CHECK(json_valid(body) AND length(body) <= 4194304),
 body_sha256 TEXT NOT NULL CHECK(length(body_sha256)=64 AND body_sha256 NOT GLOB '*[^0-9a-f]*'),
 built_at TEXT NOT NULL
) STRICT;
CREATE TRIGGER slop_distribution_trees_in_order BEFORE INSERT ON slop_distribution_trees WHEN NEW.id <> coalesce((SELECT max(id) FROM slop_distribution_trees), 0) + 1 BEGIN SELECT RAISE(ABORT, 'trees are numbered in order'); END;
CREATE TRIGGER slop_distribution_trees_no_update BEFORE UPDATE ON slop_distribution_trees BEGIN SELECT RAISE(ABORT, 'trees are immutable'); END;
CREATE TRIGGER slop_distribution_trees_no_delete BEFORE DELETE ON slop_distribution_trees BEGIN SELECT RAISE(ABORT, 'trees are immutable'); END;
CREATE TABLE slop_distribution_pins (
 github_id TEXT PRIMARY KEY CHECK(length(github_id) BETWEEN 1 AND 20 AND github_id NOT GLOB '*[^0-9]*'),
 wallet TEXT NOT NULL UNIQUE CHECK(length(wallet)=42 AND wallet GLOB '0x*' AND substr(wallet,3) NOT GLOB '*[^0-9a-f]*'),
 block INTEGER NOT NULL CHECK(block > 0),
 claim_id TEXT NOT NULL CHECK(length(claim_id) BETWEEN 1 AND 200),
 record_sha256 TEXT NOT NULL CHECK(length(record_sha256) BETWEEN 1 AND 128),
 tree_id INTEGER NOT NULL REFERENCES slop_distribution_trees(id),
 pinned_at TEXT NOT NULL
) STRICT;
CREATE TRIGGER slop_distribution_pins_live_only BEFORE INSERT ON slop_distribution_pins WHEN coalesce((SELECT live FROM slop_distribution_trees WHERE id = NEW.tree_id), 0) <> 1 BEGIN SELECT RAISE(ABORT, 'wallets are pinned only by a live tree'); END;
CREATE TRIGGER slop_distribution_pins_no_update BEFORE UPDATE ON slop_distribution_pins BEGIN SELECT RAISE(ABORT, 'pins are permanent'); END;
CREATE TRIGGER slop_distribution_pins_no_delete BEFORE DELETE ON slop_distribution_pins BEGIN SELECT RAISE(ABORT, 'pins are permanent'); END;
