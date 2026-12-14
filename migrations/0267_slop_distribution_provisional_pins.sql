-- spec/settlement/slopDistribution.md, "A tree pins only finalized payable wallets, provisionally in dry run and for the distributor's lifetime once live"
CREATE TABLE slop_distribution_provisional_pins (
 tree_id INTEGER NOT NULL REFERENCES slop_distribution_trees(id),
 github_id TEXT NOT NULL CHECK(length(github_id) BETWEEN 1 AND 20 AND github_id NOT GLOB '*[^0-9]*'),
 wallet TEXT NOT NULL CHECK(length(wallet)=42 AND wallet GLOB '0x*' AND substr(wallet,3) NOT GLOB '*[^0-9a-f]*'),
 block INTEGER NOT NULL CHECK(block > 0),
 PRIMARY KEY (tree_id, github_id),
 UNIQUE (tree_id, wallet)
) STRICT;
CREATE TRIGGER slop_distribution_provisional_pins_dry_run BEFORE INSERT ON slop_distribution_provisional_pins WHEN coalesce((SELECT live FROM slop_distribution_trees WHERE id = NEW.tree_id), 1) <> 0 BEGIN SELECT RAISE(ABORT, 'provisional pins belong to a dry-run tree'); END;
CREATE TRIGGER slop_distribution_provisional_pins_no_update BEFORE UPDATE ON slop_distribution_provisional_pins BEGIN SELECT RAISE(ABORT, 'provisional pins are immutable'); END;
CREATE TRIGGER slop_distribution_provisional_pins_no_delete BEFORE DELETE ON slop_distribution_provisional_pins BEGIN SELECT RAISE(ABORT, 'provisional pins are immutable'); END;
