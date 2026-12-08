-- spec/security/fixPools.md, "A new programme charges the 15% security fee on top while earlier 75/25 programmes keep their immutable terms"
PRAGMA foreign_keys = OFF;
PRAGMA defer_foreign_keys = ON;

CREATE TABLE security_fix_programmes_0242_copy (
  id TEXT,
  project_id TEXT,
  kind TEXT,
  status TEXT,
  fee_mode TEXT,
  asset TEXT,
  pool_budget_minor TEXT,
  default_award_minor TEXT,
  monthly_budget_minor TEXT,
  monthly_price_minor TEXT,
  active_month INTEGER,
  month_spend_minor TEXT,
  committed_minor TEXT,
  open_reserved_minor TEXT,
  funding_finalized INTEGER,
  funding_observed_at TEXT,
  funding_asset TEXT,
  funding_free_minor TEXT,
  sponsor_github_id TEXT,
  reviewer_github_ids TEXT,
  revision INTEGER,
  created_at TEXT,
  updated_at TEXT
) STRICT;

INSERT INTO security_fix_programmes_0242_copy (
  id, project_id, kind, status, fee_mode, asset,
  pool_budget_minor, default_award_minor, monthly_budget_minor, monthly_price_minor,
  active_month, month_spend_minor, committed_minor, open_reserved_minor,
  funding_finalized, funding_observed_at, funding_asset, funding_free_minor,
  sponsor_github_id, reviewer_github_ids, revision, created_at, updated_at
)
SELECT
  id, project_id, kind, status, fee_mode, asset,
  pool_budget_minor, default_award_minor, monthly_budget_minor, monthly_price_minor,
  active_month, month_spend_minor, committed_minor, open_reserved_minor,
  funding_finalized, funding_observed_at, funding_asset, funding_free_minor,
  sponsor_github_id, reviewer_github_ids, revision, created_at, updated_at
FROM security_fix_programmes;

DROP TRIGGER security_fix_programmes_no_delete;
DROP TRIGGER security_fix_programmes_immutable_terms;
DROP INDEX security_fix_programmes_project_idx;
DROP TABLE security_fix_programmes;

CREATE TABLE security_fix_programmes (
  id TEXT PRIMARY KEY CHECK (id GLOB 'sfp_*' AND length(id) BETWEEN 10 AND 80),
  project_id TEXT NOT NULL REFERENCES projects(id),
  kind TEXT NOT NULL CHECK (kind IN ('fix-pool', 'continuous-monthly')),
  status TEXT NOT NULL CHECK (status IN ('paused', 'open', 'closed')),
  fee_mode TEXT NOT NULL CHECK (fee_mode IN ('deduct-from-gross-75-25', 'sponsor-on-top-15')),
  asset TEXT NOT NULL CHECK (length(asset) BETWEEN 1 AND 128),
  pool_budget_minor TEXT NOT NULL CHECK (pool_budget_minor GLOB '[0-9]*' AND pool_budget_minor NOT GLOB '*[^0-9]*' AND length(pool_budget_minor) BETWEEN 1 AND 39),
  default_award_minor TEXT NOT NULL CHECK (default_award_minor GLOB '[1-9]*' AND default_award_minor NOT GLOB '*[^0-9]*' AND length(default_award_minor) BETWEEN 1 AND 39),
  monthly_budget_minor TEXT NOT NULL CHECK (monthly_budget_minor GLOB '[0-9]*' AND monthly_budget_minor NOT GLOB '*[^0-9]*' AND length(monthly_budget_minor) BETWEEN 1 AND 39),
  monthly_price_minor TEXT NOT NULL CHECK (monthly_price_minor GLOB '[0-9]*' AND monthly_price_minor NOT GLOB '*[^0-9]*' AND length(monthly_price_minor) BETWEEN 1 AND 39),
  active_month INTEGER NOT NULL DEFAULT 0 CHECK (active_month >= 0),
  month_spend_minor TEXT NOT NULL DEFAULT '0' CHECK (month_spend_minor GLOB '[0-9]*' AND month_spend_minor NOT GLOB '*[^0-9]*' AND length(month_spend_minor) BETWEEN 1 AND 39),
  committed_minor TEXT NOT NULL DEFAULT '0' CHECK (committed_minor GLOB '[0-9]*' AND committed_minor NOT GLOB '*[^0-9]*' AND length(committed_minor) BETWEEN 1 AND 39),
  open_reserved_minor TEXT NOT NULL DEFAULT '0' CHECK (open_reserved_minor GLOB '[0-9]*' AND open_reserved_minor NOT GLOB '*[^0-9]*' AND length(open_reserved_minor) BETWEEN 1 AND 39),
  funding_finalized INTEGER NOT NULL DEFAULT 0 CHECK (funding_finalized IN (0, 1)),
  funding_observed_at TEXT,
  funding_asset TEXT NOT NULL DEFAULT '',
  funding_free_minor TEXT NOT NULL DEFAULT '0' CHECK (funding_free_minor GLOB '[0-9]*' AND funding_free_minor NOT GLOB '*[^0-9]*' AND length(funding_free_minor) BETWEEN 1 AND 39),
  sponsor_github_id TEXT NOT NULL CHECK (sponsor_github_id GLOB '[1-9]*' AND sponsor_github_id NOT GLOB '*[^0-9]*'),
  reviewer_github_ids TEXT NOT NULL CHECK (json_valid(reviewer_github_ids)),
  revision INTEGER NOT NULL CHECK (revision > 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (
    (kind = 'fix-pool' AND pool_budget_minor GLOB '[1-9]*' AND monthly_budget_minor = '0' AND monthly_price_minor = '0' AND active_month = 0 AND month_spend_minor = '0')
    OR (kind = 'continuous-monthly' AND pool_budget_minor = '0' AND monthly_budget_minor GLOB '[1-9]*')
  )
) STRICT;

INSERT INTO security_fix_programmes (
  id, project_id, kind, status, fee_mode, asset,
  pool_budget_minor, default_award_minor, monthly_budget_minor, monthly_price_minor,
  active_month, month_spend_minor, committed_minor, open_reserved_minor,
  funding_finalized, funding_observed_at, funding_asset, funding_free_minor,
  sponsor_github_id, reviewer_github_ids, revision, created_at, updated_at
)
SELECT
  id, project_id, kind, status, fee_mode, asset,
  pool_budget_minor, default_award_minor, monthly_budget_minor, monthly_price_minor,
  active_month, month_spend_minor, committed_minor, open_reserved_minor,
  funding_finalized, funding_observed_at, funding_asset, funding_free_minor,
  sponsor_github_id, reviewer_github_ids, revision, created_at, updated_at
FROM security_fix_programmes_0242_copy;

DROP TABLE security_fix_programmes_0242_copy;

CREATE INDEX security_fix_programmes_project_idx ON security_fix_programmes(project_id, status);

CREATE TRIGGER security_fix_programmes_no_delete BEFORE DELETE ON security_fix_programmes
BEGIN SELECT RAISE(ABORT, 'security fix programmes are never removed'); END;

CREATE TRIGGER security_fix_programmes_immutable_terms BEFORE UPDATE ON security_fix_programmes
WHEN NEW.project_id <> OLD.project_id
  OR NEW.kind <> OLD.kind
  OR NEW.fee_mode <> OLD.fee_mode
  OR NEW.asset <> OLD.asset
  OR NEW.pool_budget_minor <> OLD.pool_budget_minor
  OR NEW.default_award_minor <> OLD.default_award_minor
  OR NEW.monthly_budget_minor <> OLD.monthly_budget_minor
  OR NEW.monthly_price_minor <> OLD.monthly_price_minor
  OR NEW.sponsor_github_id <> OLD.sponsor_github_id
  OR NEW.revision < OLD.revision
  OR NEW.active_month < OLD.active_month
BEGIN SELECT RAISE(ABORT, 'published fix programme terms are immutable'); END;

PRAGMA foreign_keys = ON;
