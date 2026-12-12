-- spec/fees/distributionFunding.md, "Each funding evaluation checks the distributor, the amount, the filings, the treasury balance and the gas, in order"
CREATE TABLE slop_distribution_funding_decisions (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 root INTEGER NOT NULL CHECK(root > 0),
 state TEXT NOT NULL CHECK(state IN ('quoted','pending','skipped')),
 reason TEXT NOT NULL CHECK(reason IN ('none','distributor_mismatch','already_funded','token_paused','above_growth_cap','above_filed','above_share','below_treasury','gas_above')),
 amount_base TEXT NOT NULL CHECK(length(amount_base) BETWEEN 1 AND 78 AND amount_base NOT GLOB '*[^0-9]*'),
 root_total_base TEXT NOT NULL CHECK(length(root_total_base) BETWEEN 1 AND 78 AND root_total_base NOT GLOB '*[^0-9]*'),
 distributor_balance_base TEXT NOT NULL CHECK(length(distributor_balance_base) BETWEEN 1 AND 78 AND distributor_balance_base NOT GLOB '*[^0-9]*'),
 claimed_base TEXT NOT NULL CHECK(length(claimed_base) BETWEEN 1 AND 78 AND claimed_base NOT GLOB '*[^0-9]*'),
 wallet_balance_base TEXT NOT NULL CHECK(length(wallet_balance_base) BETWEEN 1 AND 78 AND wallet_balance_base NOT GLOB '*[^0-9]*'),
 treasury_base TEXT NOT NULL CHECK(length(treasury_base) BETWEEN 1 AND 78 AND treasury_base NOT GLOB '*[^0-9]*'),
 finalized_block INTEGER NOT NULL CHECK(finalized_block >= 0),
 live INTEGER NOT NULL CHECK(live IN (0,1)),
 decided_at TEXT NOT NULL
) STRICT;
CREATE TRIGGER slop_distribution_funding_decisions_no_update BEFORE UPDATE ON slop_distribution_funding_decisions BEGIN SELECT RAISE(ABORT, 'funding decisions are append-only'); END;
CREATE TRIGGER slop_distribution_funding_decisions_no_delete BEFORE DELETE ON slop_distribution_funding_decisions BEGIN SELECT RAISE(ABORT, 'funding decisions are append-only'); END;
