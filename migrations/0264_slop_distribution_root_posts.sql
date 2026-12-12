-- spec/settlement/slopDistribution.md, "The poster posts the newest live tree that fits the growth cap, only once no funding transfer for it is open"; spec/settlement/slopDistribution.md, "A member claims from the pinned wallet at once; the owner voids only before the first claim, and a correction feeds the next tree"; spec/settlement/referralPublication.md, "Every signed root reserves gas and journals its exact identity first"
CREATE TABLE slop_distribution_root_posts (
 id TEXT PRIMARY KEY CHECK (id GLOB 'dpost_*' AND length(id) BETWEEN 12 AND 80),
 run_id TEXT NOT NULL CHECK (length(run_id) BETWEEN 8 AND 80),
 tree_id INTEGER NOT NULL REFERENCES slop_distribution_trees(id),
 epoch INTEGER NOT NULL CHECK (epoch >= 0),
 network TEXT NOT NULL CHECK (network IN ('robinhood-testnet', 'robinhood-mainnet')),
 distributor TEXT NOT NULL CHECK (length(distributor) = 42 AND distributor GLOB '0x*'),
 token TEXT NOT NULL CHECK (length(token) = 42 AND token GLOB '0x*'),
 poster TEXT NOT NULL CHECK (length(poster) = 42 AND poster GLOB '0x*'),
 merkle_root TEXT NOT NULL CHECK (length(merkle_root) = 66 AND merkle_root GLOB '0x*'),
 total_base TEXT NOT NULL CHECK (total_base GLOB '[0-9]*' AND total_base NOT GLOB '*[^0-9]*' AND length(total_base) <= 78),
 tx_id TEXT NOT NULL CHECK (length(tx_id) = 66 AND tx_id GLOB '0x*'),
 raw_tx TEXT NOT NULL CHECK (length(raw_tx) BETWEEN 10 AND 16384),
 evm_nonce INTEGER NOT NULL CHECK (evm_nonce >= 0),
 state TEXT NOT NULL CHECK (state IN ('submitted', 'unknown', 'finalized', 'failed', 'voided')),
 reason TEXT CHECK (reason IS NULL OR length(reason) BETWEEN 1 AND 500),
 block_number TEXT CHECK (block_number IS NULL OR (block_number GLOB '[0-9]*' AND block_number NOT GLOB '*[^0-9]*')),
 void_acknowledged_at TEXT,
 void_acknowledgement TEXT CHECK (void_acknowledgement IS NULL OR length(void_acknowledgement) BETWEEN 1 AND 1000),
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 submitted_at TEXT NOT NULL,
 finalized_at TEXT,
 pins_through INTEGER CHECK (pins_through IS NULL OR pins_through >= 0),
 CHECK ((state IN ('finalized', 'voided')) = (finalized_at IS NOT NULL AND block_number IS NOT NULL)),
 CHECK (state <> 'failed' OR reason IS NOT NULL),
 CHECK ((void_acknowledged_at IS NULL) = (void_acknowledgement IS NULL)),
 CHECK (void_acknowledged_at IS NULL OR state = 'voided')
) STRICT;
CREATE UNIQUE INDEX slop_distribution_root_posts_one_open ON slop_distribution_root_posts(network) WHERE state IN ('submitted', 'unknown');
CREATE UNIQUE INDEX slop_distribution_root_posts_one_per_epoch ON slop_distribution_root_posts(network, epoch) WHERE state IN ('submitted', 'unknown', 'finalized', 'voided');
CREATE UNIQUE INDEX slop_distribution_root_posts_tx ON slop_distribution_root_posts(network, tx_id);
CREATE INDEX slop_distribution_root_posts_tree ON slop_distribution_root_posts(network, tree_id, created_at);
CREATE TRIGGER slop_distribution_root_posts_identity BEFORE UPDATE ON slop_distribution_root_posts
WHEN NEW.id <> OLD.id OR NEW.run_id <> OLD.run_id OR NEW.tree_id <> OLD.tree_id
  OR NEW.epoch <> OLD.epoch OR NEW.network <> OLD.network OR NEW.distributor <> OLD.distributor
  OR NEW.token <> OLD.token OR NEW.poster <> OLD.poster OR NEW.merkle_root <> OLD.merkle_root
  OR NEW.total_base <> OLD.total_base OR NEW.tx_id <> OLD.tx_id OR NEW.raw_tx <> OLD.raw_tx
  OR NEW.evm_nonce <> OLD.evm_nonce OR NEW.created_at <> OLD.created_at
  OR NEW.submitted_at <> OLD.submitted_at
  OR (OLD.pins_through IS NOT NULL AND NEW.pins_through IS NOT OLD.pins_through)
BEGIN SELECT RAISE(ABORT, 'distribution root post identity is immutable'); END;
CREATE TRIGGER slop_distribution_root_posts_terminal BEFORE UPDATE ON slop_distribution_root_posts
WHEN OLD.state = 'failed'
  OR (OLD.state = 'finalized' AND NEW.state <> 'finalized' AND NEW.state <> 'voided')
  OR (OLD.state = 'voided' AND NEW.state <> 'voided')
  OR (OLD.void_acknowledged_at IS NOT NULL AND NEW.void_acknowledged_at IS NOT OLD.void_acknowledged_at)
BEGIN SELECT RAISE(ABORT, 'distribution root post state is final'); END;
CREATE TRIGGER slop_distribution_root_posts_no_delete BEFORE DELETE ON slop_distribution_root_posts
BEGIN SELECT RAISE(ABORT, 'distribution root posts are permanent'); END;

CREATE TABLE slop_distribution_post_gas (
 post_id TEXT PRIMARY KEY REFERENCES slop_distribution_root_posts(id),
 network TEXT NOT NULL CHECK(network IN ('robinhood-testnet','robinhood-mainnet')),
 maximum_wei INTEGER NOT NULL CHECK(maximum_wei > 0 AND maximum_wei <= 9007199254740991),
 actual_wei INTEGER CHECK(actual_wei IS NULL OR (actual_wei >= 0 AND actual_wei <= maximum_wei)),
 settled_day TEXT,
 CHECK((actual_wei IS NULL) = (settled_day IS NULL)),
 CHECK(settled_day IS NULL OR (length(settled_day)=10 AND settled_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'))
) STRICT;
CREATE INDEX slop_distribution_post_gas_network ON slop_distribution_post_gas(network);
CREATE TRIGGER slop_distribution_post_gas_immutable BEFORE UPDATE ON slop_distribution_post_gas
WHEN NEW.post_id IS NOT OLD.post_id OR NEW.network IS NOT OLD.network
  OR NEW.maximum_wei IS NOT OLD.maximum_wei
  OR (OLD.actual_wei IS NOT NULL AND (NEW.actual_wei IS NOT OLD.actual_wei OR NEW.settled_day IS NOT OLD.settled_day))
BEGIN SELECT RAISE(ABORT, 'distribution native cost evidence is immutable'); END;
CREATE TRIGGER slop_distribution_post_gas_no_delete BEFORE DELETE ON slop_distribution_post_gas
BEGIN SELECT RAISE(ABORT, 'distribution native cost evidence is permanent'); END;

CREATE TABLE slop_distribution_claim_cache (
 id TEXT PRIMARY KEY CHECK (id = 'program'),
 body TEXT CHECK (body IS NULL OR json_valid(body)),
 observed_at TEXT,
 error_at TEXT,
 CHECK ((body IS NULL) = (observed_at IS NULL))
) STRICT;
