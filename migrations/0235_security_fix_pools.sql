-- spec/security/fixPools.md, "A programme configures immutable terms under the existing approved fee policy"
-- spec/security/fixPools.md, "Opening and monthly rollovers require fresh finalized vault funds from the funding observer"
-- spec/security/fixPools.md, "Known vulnerabilities register privately and accept at most one independent fix within budget"
-- spec/security/fixPools.md, "Shipping precedes disclosure, finalized payouts settle once, and undisclosed findings never declassify"
CREATE TABLE security_fix_programmes (
  id TEXT PRIMARY KEY CHECK (id GLOB 'sfp_*' AND length(id) BETWEEN 10 AND 80),
  project_id TEXT NOT NULL REFERENCES projects(id),
  kind TEXT NOT NULL CHECK (kind IN ('fix-pool', 'continuous-monthly')),
  status TEXT NOT NULL CHECK (status IN ('paused', 'open', 'closed')),
  fee_mode TEXT NOT NULL CHECK (fee_mode = 'deduct-from-gross-75-25'),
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

CREATE TABLE security_fix_programme_months (
  programme_id TEXT NOT NULL REFERENCES security_fix_programmes(id),
  month INTEGER NOT NULL CHECK (month > 0),
  monthly_budget_minor TEXT NOT NULL CHECK (monthly_budget_minor GLOB '[1-9]*' AND monthly_budget_minor NOT GLOB '*[^0-9]*' AND length(monthly_budget_minor) BETWEEN 1 AND 39),
  monthly_price_minor TEXT NOT NULL CHECK (monthly_price_minor GLOB '[0-9]*' AND monthly_price_minor NOT GLOB '*[^0-9]*' AND length(monthly_price_minor) BETWEEN 1 AND 39),
  opened_by_github_id TEXT NOT NULL CHECK (opened_by_github_id GLOB '[1-9]*' AND opened_by_github_id NOT GLOB '*[^0-9]*'),
  funding_observed_at TEXT NOT NULL,
  opened_at TEXT NOT NULL,
  PRIMARY KEY (programme_id, month)
) STRICT;

CREATE TRIGGER security_fix_programme_months_no_update BEFORE UPDATE ON security_fix_programme_months
BEGIN SELECT RAISE(ABORT, 'continuous security months are append-only'); END;

CREATE TRIGGER security_fix_programme_months_no_delete BEFORE DELETE ON security_fix_programme_months
BEGIN SELECT RAISE(ABORT, 'continuous security months are append-only'); END;

CREATE TABLE security_fix_vulnerabilities (
  id TEXT PRIMARY KEY CHECK (id GLOB 'sfv_*' AND length(id) BETWEEN 10 AND 80),
  programme_id TEXT NOT NULL REFERENCES security_fix_programmes(id),
  slot_index INTEGER NOT NULL CHECK (slot_index > 0),
  private_finding TEXT NOT NULL CHECK (length(private_finding) BETWEEN 1 AND 65536),
  finding_sha256 TEXT NOT NULL CHECK (length(finding_sha256) = 64),
  fixed_award_minor TEXT NOT NULL CHECK (fixed_award_minor GLOB '[1-9]*' AND fixed_award_minor NOT GLOB '*[^0-9]*' AND length(fixed_award_minor) BETWEEN 1 AND 39),
  fix_stage TEXT NOT NULL CHECK (fix_stage IN ('open', 'fix-submitted', 'fix-accepted', 'shipped')),
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'disclosed')),
  fix_author_github_id TEXT,
  submitted_patch_sha256 TEXT CHECK (submitted_patch_sha256 IS NULL OR length(submitted_patch_sha256) = 64),
  accepted_patch_sha256 TEXT CHECK (accepted_patch_sha256 IS NULL OR length(accepted_patch_sha256) = 64),
  accepted_by_github_id TEXT,
  accepted_month INTEGER NOT NULL DEFAULT 0 CHECK (accepted_month >= 0),
  settled_receipt_id TEXT,
  revision INTEGER NOT NULL CHECK (revision > 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (programme_id, slot_index),
  CHECK (visibility = 'private' OR fix_stage = 'shipped'),
  CHECK (accepted_by_github_id IS NULL OR fix_author_github_id IS NULL OR accepted_by_github_id <> fix_author_github_id)
) STRICT;

CREATE INDEX security_fix_vulnerabilities_programme_idx ON security_fix_vulnerabilities(programme_id, fix_stage);

CREATE TRIGGER security_fix_vulnerabilities_no_delete BEFORE DELETE ON security_fix_vulnerabilities
BEGIN SELECT RAISE(ABORT, 'security fix vulnerabilities are permanent records'); END;

CREATE TRIGGER security_fix_vulnerabilities_privacy_and_permanence BEFORE UPDATE ON security_fix_vulnerabilities
WHEN NEW.programme_id <> OLD.programme_id
  OR NEW.slot_index <> OLD.slot_index
  OR NEW.finding_sha256 <> OLD.finding_sha256
  OR NEW.fixed_award_minor <> OLD.fixed_award_minor
  OR NEW.revision < OLD.revision
  OR (OLD.visibility = 'disclosed' AND NEW.visibility <> 'disclosed')
  OR (OLD.visibility = 'private' AND NEW.visibility = 'disclosed' AND OLD.fix_stage <> 'shipped')
  OR (
    OLD.fix_stage IN ('fix-accepted', 'shipped') AND (
      NEW.fix_stage NOT IN ('fix-accepted', 'shipped')
      OR (OLD.fix_stage = 'shipped' AND NEW.fix_stage <> 'shipped')
      OR NEW.fix_author_github_id IS NOT OLD.fix_author_github_id
      OR NEW.accepted_patch_sha256 IS NOT OLD.accepted_patch_sha256
      OR NEW.accepted_by_github_id IS NOT OLD.accepted_by_github_id
      OR NEW.accepted_month <> OLD.accepted_month
      OR (OLD.settled_receipt_id IS NOT NULL AND NEW.settled_receipt_id IS NOT OLD.settled_receipt_id)
    )
  )
BEGIN SELECT RAISE(ABORT, 'accepted fix records are permanent and findings stay private until shipped'); END;

CREATE TABLE security_fix_pool_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  programme_id TEXT NOT NULL REFERENCES security_fix_programmes(id),
  programme_revision INTEGER NOT NULL CHECK (programme_revision > 0),
  kind TEXT NOT NULL,
  actor_github_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 128),
  detail TEXT NOT NULL CHECK (json_valid(detail)),
  created_at TEXT NOT NULL,
  UNIQUE (programme_id, idempotency_key),
  UNIQUE (programme_id, programme_revision)
) STRICT;

CREATE TRIGGER security_fix_pool_events_no_update BEFORE UPDATE ON security_fix_pool_events
BEGIN SELECT RAISE(ABORT, 'security fix pool events are append-only'); END;

CREATE TRIGGER security_fix_pool_events_no_delete BEFORE DELETE ON security_fix_pool_events
BEGIN SELECT RAISE(ABORT, 'security fix pool events are append-only'); END;

CREATE TABLE security_fix_pool_access_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  programme_id TEXT NOT NULL REFERENCES security_fix_programmes(id),
  vulnerability_id TEXT NOT NULL REFERENCES security_fix_vulnerabilities(id),
  actor_github_id TEXT NOT NULL,
  actor_role TEXT NOT NULL CHECK (actor_role IN ('sponsor', 'reviewer')),
  access_kind TEXT NOT NULL CHECK (access_kind IN ('read', 'write')),
  created_at TEXT NOT NULL
) STRICT;

CREATE TRIGGER security_fix_pool_access_log_no_update BEFORE UPDATE ON security_fix_pool_access_log
BEGIN SELECT RAISE(ABORT, 'security fix pool access logs are append-only'); END;

CREATE TRIGGER security_fix_pool_access_log_no_delete BEFORE DELETE ON security_fix_pool_access_log
BEGIN SELECT RAISE(ABORT, 'security fix pool access logs are append-only'); END;
