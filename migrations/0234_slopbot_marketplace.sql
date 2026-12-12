CREATE TABLE slopbot_marketplace_accounts (
  account_id INTEGER PRIMARY KEY CHECK (account_id > 0),
  account_login TEXT NOT NULL,
  account_type TEXT NOT NULL CHECK (account_type IN ('User', 'Organization')),
  plan_id INTEGER,
  plan_name TEXT,
  plan_tier TEXT NOT NULL CHECK (plan_tier IN ('none', 'free', 'paid_org')),
  pending_plan_tier TEXT NOT NULL DEFAULT 'none' CHECK (pending_plan_tier IN ('none', 'free', 'paid_org')),
  billing_cycle TEXT CHECK (billing_cycle IS NULL OR billing_cycle IN ('monthly', 'yearly')),
  unit_count INTEGER NOT NULL DEFAULT 1 CHECK (unit_count >= 0),
  on_free_trial INTEGER NOT NULL DEFAULT 0 CHECK (on_free_trial IN (0, 1)),
  cancelled_at TEXT,
  effective_at INTEGER NOT NULL CHECK (effective_at >= 0),
  next_billing_date TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (cancelled_at IS NULL OR (plan_tier = 'none' AND pending_plan_tier = 'none')),
  CHECK (plan_tier <> 'paid_org' OR account_type = 'Organization'),
  CHECK (pending_plan_tier <> 'paid_org' OR account_type = 'Organization')
) STRICT;

CREATE INDEX slopbot_marketplace_accounts_active
  ON slopbot_marketplace_accounts(plan_tier)
  WHERE cancelled_at IS NULL AND plan_tier <> 'none';

CREATE TABLE slopbot_marketplace_deliveries (
  delivery_id TEXT PRIMARY KEY,
  account_id INTEGER,
  action TEXT NOT NULL,
  effective_at INTEGER,
  processed_at TEXT NOT NULL
) STRICT;

CREATE INDEX slopbot_marketplace_deliveries_account
  ON slopbot_marketplace_deliveries(account_id, processed_at);

CREATE TABLE slopbot_gate_only_repositories (
  repository_id INTEGER PRIMARY KEY CHECK (repository_id > 0),
  installation_id INTEGER NOT NULL CHECK (installation_id > 0),
  account_id INTEGER NOT NULL CHECK (account_id > 0),
  owner TEXT NOT NULL,
  repo TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  amount_minor TEXT NOT NULL DEFAULT '2000000',
  enabled_since TEXT NOT NULL,
  standing_deposits INTEGER NOT NULL DEFAULT 1 CHECK (standing_deposits IN (0, 1)),
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX slopbot_gate_only_repositories_account
  ON slopbot_gate_only_repositories(account_id, enabled);

CREATE INDEX slopbot_gate_only_repositories_installation
  ON slopbot_gate_only_repositories(installation_id, enabled);
