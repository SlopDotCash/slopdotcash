-- spec/settlement/reviewFund.md, "Story: Pay a flat fee for each qualifying review decision"
CREATE TABLE review_funds (
 id TEXT PRIMARY KEY CHECK(length(id) BETWEEN 1 AND 64 AND id NOT GLOB '*[^a-z0-9-]*'),
 project_id TEXT NOT NULL CHECK(length(project_id) BETWEEN 1 AND 64 AND project_id NOT GLOB '*[^a-z0-9-]*'),
 sponsor_name TEXT NOT NULL CHECK(length(sponsor_name) BETWEEN 1 AND 120),
 network TEXT NOT NULL CHECK(length(network) BETWEEN 1 AND 40),
 chain TEXT NOT NULL CHECK(chain IN ('base', 'ethereum', 'robinhood', 'solana')),
 vault TEXT NOT NULL CHECK(length(vault) BETWEEN 1 AND 128),
 asset_address TEXT NOT NULL CHECK(length(asset_address) BETWEEN 1 AND 128),
 asset_decimals INTEGER NOT NULL CHECK(asset_decimals BETWEEN 0 AND 36),
 created_by TEXT NOT NULL CHECK(length(created_by) BETWEEN 1 AND 20 AND created_by NOT GLOB '*[^0-9]*' AND created_by NOT GLOB '0*'),
 created_at TEXT NOT NULL
) STRICT;
CREATE INDEX review_funds_by_project ON review_funds(project_id, created_at);
CREATE TRIGGER review_funds_no_update BEFORE UPDATE ON review_funds
BEGIN SELECT RAISE(ABORT, 'review fund identity immutable'); END;
CREATE TRIGGER review_funds_no_delete BEFORE DELETE ON review_funds
BEGIN SELECT RAISE(ABORT, 'review fund permanent'); END;

CREATE TABLE review_fund_terms (
 fund_id TEXT NOT NULL REFERENCES review_funds(id),
 sequence INTEGER NOT NULL CHECK(sequence > 0),
 fee_per_decision_base TEXT NOT NULL CHECK(length(fee_per_decision_base) BETWEEN 1 AND 39 AND fee_per_decision_base NOT GLOB '*[^0-9]*'),
 maintainer_cap_base TEXT NOT NULL CHECK(length(maintainer_cap_base) BETWEEN 1 AND 39 AND maintainer_cap_base NOT GLOB '*[^0-9]*'),
 monthly_budget_base TEXT NOT NULL CHECK(length(monthly_budget_base) BETWEEN 1 AND 39 AND monthly_budget_base NOT GLOB '*[^0-9]*'),
 effective_from_period TEXT NOT NULL CHECK(length(effective_from_period) = 7 AND effective_from_period GLOB '[0-9][0-9][0-9][0-9]-[01][0-9]'),
 actor_id TEXT NOT NULL CHECK(length(actor_id) BETWEEN 1 AND 20 AND actor_id NOT GLOB '*[^0-9]*' AND actor_id NOT GLOB '0*'),
 created_at TEXT NOT NULL,
 PRIMARY KEY(fund_id, sequence)
) STRICT;
CREATE INDEX review_fund_terms_effective ON review_fund_terms(fund_id, effective_from_period, sequence);
CREATE TRIGGER review_fund_terms_no_update BEFORE UPDATE ON review_fund_terms
BEGIN SELECT RAISE(ABORT, 'review fund terms immutable'); END;
CREATE TRIGGER review_fund_terms_no_delete BEFORE DELETE ON review_fund_terms
BEGIN SELECT RAISE(ABORT, 'review fund terms permanent'); END;

CREATE TABLE review_fund_months (
 fund_id TEXT NOT NULL REFERENCES review_funds(id),
 period TEXT NOT NULL CHECK(length(period) = 7 AND period GLOB '[0-9][0-9][0-9][0-9]-[01][0-9]'),
 project_id TEXT NOT NULL CHECK(length(project_id) BETWEEN 1 AND 64 AND project_id NOT GLOB '*[^a-z0-9-]*'),
 terms_sequence INTEGER NOT NULL CHECK(terms_sequence > 0),
 fee_per_decision_base TEXT NOT NULL CHECK(length(fee_per_decision_base) BETWEEN 1 AND 39 AND fee_per_decision_base NOT GLOB '*[^0-9]*'),
 maintainer_cap_base TEXT NOT NULL CHECK(length(maintainer_cap_base) BETWEEN 1 AND 39 AND maintainer_cap_base NOT GLOB '*[^0-9]*'),
 monthly_budget_base TEXT NOT NULL CHECK(length(monthly_budget_base) BETWEEN 1 AND 39 AND monthly_budget_base NOT GLOB '*[^0-9]*'),
 total_paid_base TEXT NOT NULL CHECK(length(total_paid_base) BETWEEN 1 AND 39 AND total_paid_base NOT GLOB '*[^0-9]*'),
 counted_decisions INTEGER NOT NULL CHECK(counted_decisions >= 0),
 paid_decisions INTEGER NOT NULL CHECK(paid_decisions >= 0 AND paid_decisions <= counted_decisions),
 capped_decisions INTEGER NOT NULL CHECK(capped_decisions >= 0),
 budget_stopped_decisions INTEGER NOT NULL CHECK(budget_stopped_decisions >= 0),
 excluded_decisions INTEGER NOT NULL CHECK(excluded_decisions >= 0),
 decisions_json TEXT NOT NULL CHECK(json_valid(decisions_json)),
 decisions_sha256 TEXT NOT NULL CHECK(length(decisions_sha256) = 64 AND decisions_sha256 NOT GLOB '*[^0-9a-f]*'),
 report_sha256 TEXT NOT NULL CHECK(length(report_sha256) = 64 AND report_sha256 NOT GLOB '*[^0-9a-f]*'),
 settled_at TEXT NOT NULL,
 PRIMARY KEY(fund_id, period),
 FOREIGN KEY(fund_id, terms_sequence) REFERENCES review_fund_terms(fund_id, sequence),
 CHECK(paid_decisions + capped_decisions + budget_stopped_decisions + excluded_decisions = counted_decisions)
) STRICT;
CREATE TRIGGER review_fund_months_no_update BEFORE UPDATE ON review_fund_months
BEGIN SELECT RAISE(ABORT, 'review fund settled month immutable'); END;
CREATE TRIGGER review_fund_months_no_delete BEFORE DELETE ON review_fund_months
BEGIN SELECT RAISE(ABORT, 'review fund settled month permanent'); END;

CREATE TABLE review_fund_receipts (
 fund_id TEXT NOT NULL,
 period TEXT NOT NULL,
 sequence INTEGER NOT NULL CHECK(sequence > 0),
 repository TEXT NOT NULL CHECK(length(repository) BETWEEN 3 AND 200),
 pull_number INTEGER NOT NULL CHECK(pull_number > 0),
 outcome TEXT NOT NULL CHECK(outcome IN ('merged', 'closed')),
 decided_at TEXT NOT NULL,
 author_login TEXT NOT NULL CHECK(length(author_login) BETWEEN 1 AND 39),
 decider_github_id TEXT NOT NULL CHECK(length(decider_github_id) BETWEEN 1 AND 20 AND decider_github_id NOT GLOB '*[^0-9]*' AND decider_github_id NOT GLOB '0*'),
 decider_login TEXT NOT NULL CHECK(length(decider_login) BETWEEN 1 AND 39),
 status TEXT NOT NULL CHECK(status IN ('paid', 'stopped_at_maintainer_cap', 'stopped_at_fund_budget', 'excluded')),
 amount_base TEXT NOT NULL CHECK(length(amount_base) BETWEEN 1 AND 39 AND amount_base NOT GLOB '*[^0-9]*'),
 receipt_sha256 TEXT NOT NULL CHECK(length(receipt_sha256) = 64 AND receipt_sha256 NOT GLOB '*[^0-9a-f]*'),
 PRIMARY KEY(fund_id, period, repository, pull_number),
 UNIQUE(fund_id, period, sequence),
 FOREIGN KEY(fund_id, period) REFERENCES review_fund_months(fund_id, period),
 CHECK(lower(author_login) != lower(decider_login)),
 CHECK((status = 'paid' AND amount_base != '0') OR (status != 'paid' AND amount_base = '0'))
) STRICT;
CREATE INDEX review_fund_receipts_by_decider ON review_fund_receipts(fund_id, period, decider_github_id, sequence);
CREATE TRIGGER review_fund_receipts_no_update BEFORE UPDATE ON review_fund_receipts
BEGIN SELECT RAISE(ABORT, 'review fund receipt immutable'); END;
CREATE TRIGGER review_fund_receipts_no_delete BEFORE DELETE ON review_fund_receipts
BEGIN SELECT RAISE(ABORT, 'review fund receipt permanent'); END;

CREATE TABLE review_fund_payouts (
 fund_id TEXT NOT NULL,
 period TEXT NOT NULL,
 github_user_id TEXT NOT NULL CHECK(length(github_user_id) BETWEEN 1 AND 20 AND github_user_id NOT GLOB '*[^0-9]*' AND github_user_id NOT GLOB '0*'),
 github_login TEXT NOT NULL CHECK(length(github_login) BETWEEN 1 AND 39),
 decisions INTEGER NOT NULL CHECK(decisions > 0),
 paid_decisions INTEGER NOT NULL CHECK(paid_decisions > 0 AND paid_decisions <= decisions),
 gross_base TEXT NOT NULL CHECK(length(gross_base) BETWEEN 1 AND 39 AND gross_base NOT GLOB '*[^0-9]*' AND gross_base != '0'),
 fee_base TEXT NOT NULL CHECK(length(fee_base) BETWEEN 1 AND 39 AND fee_base NOT GLOB '*[^0-9]*'),
 net_base TEXT NOT NULL CHECK(length(net_base) BETWEEN 1 AND 39 AND net_base NOT GLOB '*[^0-9]*'),
 network TEXT NOT NULL,
 vault TEXT NOT NULL,
 source_digest TEXT NOT NULL CHECK(length(source_digest) = 64 AND source_digest NOT GLOB '*[^0-9a-f]*'),
 PRIMARY KEY(fund_id, period, github_user_id),
 UNIQUE(network, vault, source_digest),
 FOREIGN KEY(fund_id, period) REFERENCES review_fund_months(fund_id, period)
) STRICT;
CREATE TRIGGER review_fund_payouts_no_update BEFORE UPDATE ON review_fund_payouts
BEGIN SELECT RAISE(ABORT, 'review fund payout immutable'); END;
CREATE TRIGGER review_fund_payouts_no_delete BEFORE DELETE ON review_fund_payouts
BEGIN SELECT RAISE(ABORT, 'review fund payout permanent'); END;
