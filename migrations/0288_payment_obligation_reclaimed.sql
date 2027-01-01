-- A prize award the owner reclaimed on chain after the unclaimed period is
-- terminal off chain too: without a reclaimed state its obligation stayed
-- reserved forever, still counted as a pending payout nobody can pay.
CREATE TABLE payment_obligations_0288_copy (
 id TEXT, project_id TEXT, github_user_id TEXT, network TEXT, chain TEXT,
 vault TEXT, asset_address TEXT, asset_decimals INTEGER, gross_base TEXT,
 fee_base TEXT, source_digest TEXT, state TEXT, created_at TEXT,
 paid_transaction TEXT
) STRICT;
INSERT INTO payment_obligations_0288_copy SELECT id,project_id,github_user_id,network,chain,vault,asset_address,asset_decimals,gross_base,fee_base,source_digest,state,created_at,paid_transaction FROM payment_obligations;
DROP TRIGGER payment_obligation_identity_immutable;
DROP TRIGGER payment_project_network_locked;
DROP TABLE payment_obligations;
CREATE TABLE payment_obligations (
 id TEXT PRIMARY KEY, project_id TEXT NOT NULL, github_user_id TEXT NOT NULL,
 network TEXT NOT NULL, chain TEXT NOT NULL CHECK(chain IN ('base','solana','robinhood','ethereum')),
 vault TEXT NOT NULL,
 asset_address TEXT NOT NULL CHECK(length(asset_address) BETWEEN 32 AND 44),
 asset_decimals INTEGER NOT NULL CHECK(asset_decimals BETWEEN 0 AND 36),
 gross_base TEXT NOT NULL CHECK(length(gross_base) BETWEEN 1 AND 39 AND gross_base GLOB '[1-9]*' AND gross_base NOT GLOB '*[^0-9]*'),
 fee_base TEXT NOT NULL CHECK(length(fee_base) BETWEEN 1 AND 39 AND (fee_base='0' OR fee_base GLOB '[1-9]*') AND fee_base NOT GLOB '*[^0-9]*'),
 source_digest TEXT NOT NULL CHECK(length(source_digest)=64),
 state TEXT NOT NULL CHECK(state IN ('reserved','paid','reclaimed')),
 created_at TEXT NOT NULL, paid_transaction TEXT
) STRICT;
INSERT INTO payment_obligations SELECT id,project_id,github_user_id,network,chain,vault,asset_address,asset_decimals,gross_base,fee_base,source_digest,state,created_at,paid_transaction FROM payment_obligations_0288_copy;
DROP TABLE payment_obligations_0288_copy;
CREATE INDEX payment_actor ON payment_obligations(github_user_id,chain,state);
CREATE UNIQUE INDEX payment_source_once ON payment_obligations(network,vault,source_digest);
CREATE TRIGGER payment_obligation_identity_immutable
BEFORE UPDATE ON payment_obligations
WHEN NEW.id != OLD.id OR NEW.project_id != OLD.project_id OR NEW.github_user_id != OLD.github_user_id
 OR NEW.network != OLD.network OR NEW.chain != OLD.chain OR NEW.vault != OLD.vault
 OR NEW.asset_address != OLD.asset_address OR NEW.asset_decimals != OLD.asset_decimals
 OR NEW.gross_base != OLD.gross_base OR NEW.fee_base != OLD.fee_base OR NEW.source_digest != OLD.source_digest
 OR (OLD.state='paid' AND (NEW.state!='paid' OR NEW.paid_transaction!=OLD.paid_transaction))
 OR (OLD.state='reclaimed' AND NEW.state!='reclaimed')
BEGIN SELECT RAISE(ABORT,'immutable payment obligation'); END;
CREATE TRIGGER payment_project_network_locked BEFORE INSERT ON payment_obligations
WHEN EXISTS(SELECT 1 FROM payment_obligations WHERE project_id=NEW.project_id AND (network!=NEW.network OR chain!=NEW.chain OR vault!=NEW.vault OR asset_address!=NEW.asset_address OR asset_decimals!=NEW.asset_decimals))
BEGIN SELECT RAISE(ABORT,'project settlement locked'); END;
