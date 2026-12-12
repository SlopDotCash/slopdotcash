-- spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"; spec/backend/sponsorProgrammes.md, "Only an out-of-rotation project unlocks a sponsor reallocation or refund intent"
CREATE TABLE sponsor_programmes (
  id TEXT PRIMARY KEY CHECK (
    length(id) BETWEEN 4 AND 64 AND id GLOB '[a-z0-9]*[a-z0-9]' AND id NOT GLOB '*[^a-z0-9-]*'
  ),
  project_id TEXT NOT NULL CHECK (length(project_id) BETWEEN 1 AND 48),
  sponsor_github_id TEXT NOT NULL CHECK (
    length(sponsor_github_id) BETWEEN 1 AND 20 AND
    sponsor_github_id GLOB '[1-9]*' AND
    sponsor_github_id NOT GLOB '*[^0-9]*'
  ),
  sponsor_login TEXT NOT NULL CHECK (length(sponsor_login) BETWEEN 1 AND 39),
  sponsor_name TEXT NOT NULL CHECK (length(sponsor_name) BETWEEN 2 AND 120),
  sponsor_website TEXT CHECK (sponsor_website IS NULL OR length(sponsor_website) BETWEEN 9 AND 500),
  start_month TEXT NOT NULL CHECK (start_month GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
  months INTEGER NOT NULL CHECK (months BETWEEN 1 AND 36),
  monthly_budget_minor TEXT NOT NULL CHECK (
    length(monthly_budget_minor) BETWEEN 1 AND 39 AND
    monthly_budget_minor GLOB '[1-9]*' AND
    monthly_budget_minor NOT GLOB '*[^0-9]*'
  ),
  asset TEXT NOT NULL CHECK (asset IN ('USDC', 'USDG')),
  network TEXT NOT NULL CHECK (network IN ('base', 'solana', 'robinhood', 'ethereum')),
  rules_url TEXT NOT NULL CHECK (length(rules_url) BETWEEN 9 AND 500),
  rules_sha256 TEXT NOT NULL CHECK (length(rules_sha256) = 64 AND rules_sha256 NOT GLOB '*[^0-9a-f]*'),
  terms_version TEXT NOT NULL CHECK (length(terms_version) BETWEEN 1 AND 80),
  terms_sha256 TEXT NOT NULL CHECK (length(terms_sha256) = 64 AND terms_sha256 NOT GLOB '*[^0-9a-f]*'),
  terms_accepted_at TEXT NOT NULL,
  fee_basis_points INTEGER NOT NULL DEFAULT 1000 CHECK (fee_basis_points = 1000),
  deposited_minor TEXT NOT NULL DEFAULT '0' CHECK (
    deposited_minor = '0' OR (deposited_minor GLOB '[1-9]*' AND deposited_minor NOT GLOB '*[^0-9]*')
  ),
  spent_minor TEXT NOT NULL DEFAULT '0' CHECK (
    spent_minor = '0' OR (spent_minor GLOB '[1-9]*' AND spent_minor NOT GLOB '*[^0-9]*')
  ),
  reallocated_minor TEXT NOT NULL DEFAULT '0' CHECK (
    reallocated_minor = '0' OR (reallocated_minor GLOB '[1-9]*' AND reallocated_minor NOT GLOB '*[^0-9]*')
  ),
  refunded_minor TEXT NOT NULL DEFAULT '0' CHECK (
    refunded_minor = '0' OR (refunded_minor GLOB '[1-9]*' AND refunded_minor NOT GLOB '*[^0-9]*')
  ),
  out_of_rotation INTEGER NOT NULL DEFAULT 0 CHECK (out_of_rotation IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX sponsor_programmes_project ON sponsor_programmes(project_id, created_at DESC);
CREATE INDEX sponsor_programmes_sponsor ON sponsor_programmes(sponsor_github_id, created_at DESC);

CREATE TRIGGER sponsor_programmes_terms_fixed
BEFORE UPDATE ON sponsor_programmes
WHEN NEW.id IS NOT OLD.id
  OR NEW.project_id IS NOT OLD.project_id
  OR NEW.sponsor_github_id IS NOT OLD.sponsor_github_id
  OR NEW.start_month IS NOT OLD.start_month
  OR NEW.months IS NOT OLD.months
  OR NEW.asset IS NOT OLD.asset
  OR NEW.network IS NOT OLD.network
  OR NEW.rules_url IS NOT OLD.rules_url
  OR NEW.rules_sha256 IS NOT OLD.rules_sha256
  OR NEW.terms_version IS NOT OLD.terms_version
  OR NEW.terms_sha256 IS NOT OLD.terms_sha256
  OR NEW.terms_accepted_at IS NOT OLD.terms_accepted_at
  OR NEW.fee_basis_points IS NOT OLD.fee_basis_points
  OR NEW.created_at IS NOT OLD.created_at
BEGIN SELECT RAISE(ABORT, 'sponsor programme identity, rules, and signed terms are immutable'); END;

CREATE TRIGGER sponsor_programmes_no_delete
BEFORE DELETE ON sponsor_programmes
BEGIN SELECT RAISE(ABORT, 'sponsor programmes are permanent'); END;

CREATE TABLE sponsor_balance_intents (
  id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 8 AND 80),
  programme_id TEXT NOT NULL REFERENCES sponsor_programmes(id),
  kind TEXT NOT NULL CHECK (kind IN ('reallocate', 'refund')),
  amount_minor TEXT NOT NULL CHECK (
    length(amount_minor) BETWEEN 1 AND 39 AND
    amount_minor GLOB '[1-9]*' AND
    amount_minor NOT GLOB '*[^0-9]*'
  ),
  target_project_id TEXT CHECK (
    (kind = 'reallocate' AND target_project_id IS NOT NULL AND length(target_project_id) BETWEEN 1 AND 48)
    OR (kind = 'refund' AND target_project_id IS NULL)
  ),
  status TEXT NOT NULL CHECK (status IN ('pending', 'executed', 'cancelled')),
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 500),
  created_by TEXT NOT NULL CHECK (
    length(created_by) BETWEEN 1 AND 20 AND
    created_by GLOB '[1-9]*' AND
    created_by NOT GLOB '*[^0-9]*'
  ),
  created_at TEXT NOT NULL,
  resolved_at TEXT,
  CHECK ((status = 'pending') = (resolved_at IS NULL))
) STRICT;

CREATE INDEX sponsor_balance_intents_programme ON sponsor_balance_intents(programme_id, created_at DESC);
CREATE UNIQUE INDEX sponsor_balance_intents_one_pending
  ON sponsor_balance_intents(programme_id) WHERE status = 'pending';

CREATE TRIGGER sponsor_balance_intents_state_fixed
BEFORE UPDATE ON sponsor_balance_intents
WHEN NEW.id IS NOT OLD.id
  OR NEW.programme_id IS NOT OLD.programme_id
  OR NEW.kind IS NOT OLD.kind
  OR NEW.amount_minor IS NOT OLD.amount_minor
  OR NEW.target_project_id IS NOT OLD.target_project_id
  OR NEW.note IS NOT OLD.note
  OR NEW.created_by IS NOT OLD.created_by
  OR NEW.created_at IS NOT OLD.created_at
  OR OLD.status <> 'pending'
BEGIN SELECT RAISE(ABORT, 'sponsor balance intents transition only once from pending'); END;

CREATE TRIGGER sponsor_balance_intents_no_delete
BEFORE DELETE ON sponsor_balance_intents
BEGIN SELECT RAISE(ABORT, 'sponsor balance intents are permanent'); END;

CREATE TABLE sponsor_programme_receipts (
  id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 8 AND 80),
  programme_id TEXT NOT NULL REFERENCES sponsor_programmes(id),
  kind TEXT NOT NULL CHECK (kind IN (
    'terms_signed', 'deposit', 'monthly_payout', 'out_of_rotation',
    'reallocation_intent', 'reallocation_executed', 'refund_intent', 'refund_executed'
  )),
  month TEXT CHECK (month IS NULL OR month GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
  amount_minor TEXT NOT NULL DEFAULT '0' CHECK (
    amount_minor = '0' OR (amount_minor GLOB '[1-9]*' AND amount_minor NOT GLOB '*[^0-9]*')
  ),
  target_project_id TEXT CHECK (target_project_id IS NULL OR length(target_project_id) BETWEEN 1 AND 48),
  tx_hash TEXT CHECK (tx_hash IS NULL OR length(tx_hash) BETWEEN 10 AND 128),
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 500),
  recorded_at TEXT NOT NULL
) STRICT;

CREATE INDEX sponsor_programme_receipts_programme ON sponsor_programme_receipts(programme_id, recorded_at ASC);

CREATE TRIGGER sponsor_programme_receipts_no_update
BEFORE UPDATE ON sponsor_programme_receipts
BEGIN SELECT RAISE(ABORT, 'sponsor programme receipts are append-only'); END;

CREATE TRIGGER sponsor_programme_receipts_no_delete
BEFORE DELETE ON sponsor_programme_receipts
BEGIN SELECT RAISE(ABORT, 'sponsor programme receipts are append-only'); END;
