-- spec/fees/distributionFunding.md, "A live funding transfer is signed only by the Worker, one at a time, and counts only from its finalized receipt"; spec/settlement/slopDistribution.md, "The poster posts the newest live tree that fits the growth cap, only once no funding transfer for it is open"
CREATE TABLE slop_distribution_funding_sends (
 tx INTEGER PRIMARY KEY CHECK(tx > 0),
 tree_id INTEGER NOT NULL REFERENCES slop_distribution_trees(id),
 amount_base TEXT NOT NULL CHECK(length(amount_base) BETWEEN 1 AND 78 AND amount_base GLOB '[1-9]*' AND amount_base NOT GLOB '*[^0-9]*'),
 fee_wallet TEXT NOT NULL CHECK(length(fee_wallet)=42 AND fee_wallet GLOB '0x*' AND substr(fee_wallet,3) NOT GLOB '*[^0-9a-f]*'),
 distributor TEXT NOT NULL CHECK(length(distributor)=42 AND distributor GLOB '0x*' AND substr(distributor,3) NOT GLOB '*[^0-9a-f]*'),
 evm_nonce INTEGER NOT NULL CHECK(evm_nonce >= 0),
 tx_id TEXT NOT NULL UNIQUE CHECK(length(tx_id)=66 AND tx_id GLOB '0x*' AND substr(tx_id,3) NOT GLOB '*[^0-9a-f]*'),
 raw_tx TEXT NOT NULL CHECK(raw_tx GLOB '0x*'),
 native_gas_id TEXT NOT NULL REFERENCES fee_native_gas(id),
 phase TEXT NOT NULL CHECK(phase IN ('submitted','unknown','finalized','failed')),
 reason TEXT CHECK(reason IS NULL OR length(reason) <= 500),
 landed_tx_id TEXT,
 transferred_base TEXT CHECK(transferred_base IS NULL OR (length(transferred_base) BETWEEN 1 AND 78 AND transferred_base NOT GLOB '*[^0-9]*')),
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 CHECK((phase = 'finalized') = (transferred_base IS NOT NULL))
) STRICT;
CREATE TRIGGER slop_distribution_funding_sends_one_open BEFORE INSERT ON slop_distribution_funding_sends
WHEN NEW.phase <> 'submitted' OR EXISTS (SELECT 1 FROM slop_distribution_funding_sends WHERE phase IN ('submitted','unknown'))
BEGIN SELECT RAISE(ABORT, 'one funding send is open at a time and starts submitted'); END;
CREATE TRIGGER slop_distribution_funding_sends_phase BEFORE UPDATE ON slop_distribution_funding_sends
WHEN NEW.tx IS NOT OLD.tx OR NEW.tree_id IS NOT OLD.tree_id OR NEW.amount_base IS NOT OLD.amount_base OR NEW.fee_wallet IS NOT OLD.fee_wallet
  OR NEW.distributor IS NOT OLD.distributor OR NEW.evm_nonce IS NOT OLD.evm_nonce OR NEW.tx_id IS NOT OLD.tx_id OR NEW.raw_tx IS NOT OLD.raw_tx
  OR NEW.native_gas_id IS NOT OLD.native_gas_id OR NEW.created_at IS NOT OLD.created_at
  OR OLD.phase IN ('finalized','failed') OR (OLD.phase = 'unknown' AND NEW.phase = 'submitted')
BEGIN SELECT RAISE(ABORT, 'a funding send changes only its phase, forward'); END;
CREATE TRIGGER slop_distribution_funding_sends_no_delete BEFORE DELETE ON slop_distribution_funding_sends
BEGIN SELECT RAISE(ABORT, 'funding sends are permanent'); END;
