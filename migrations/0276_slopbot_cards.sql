-- spec/slopbot/cardGate.md, "Story: Ask a new contributor to save a card, and record what a maintainer decided"
CREATE TABLE card_repositories (
  repository_id INTEGER PRIMARY KEY CHECK (repository_id > 0),
  installation_id INTEGER NOT NULL CHECK (installation_id > 0),
  owner TEXT NOT NULL CHECK (length(owner) BETWEEN 1 AND 100),
  repo TEXT NOT NULL CHECK (length(repo) BETWEEN 1 AND 100),
  enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
  enabled_since TEXT NOT NULL,
  enabled_by INTEGER NOT NULL CHECK (enabled_by > 0),
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX card_repositories_name ON card_repositories (lower(owner), lower(repo), updated_at);

CREATE TABLE card_trusted (
  repository_id INTEGER NOT NULL CHECK (repository_id > 0),
  github_id INTEGER NOT NULL CHECK (github_id > 0),
  login TEXT NOT NULL CHECK (length(login) BETWEEN 1 AND 100),
  added_by INTEGER NOT NULL CHECK (added_by > 0),
  added_at TEXT NOT NULL,
  PRIMARY KEY (repository_id, github_id)
) STRICT;

CREATE TABLE card_asks (
  repository_id INTEGER NOT NULL CHECK (repository_id > 0),
  pull_number INTEGER NOT NULL CHECK (pull_number > 0),
  author_id INTEGER NOT NULL CHECK (author_id > 0),
  author_login TEXT NOT NULL CHECK (length(author_login) BETWEEN 1 AND 100),
  asked_at TEXT NOT NULL,
  close_at TEXT,
  comment_id INTEGER CHECK (comment_id IS NULL OR comment_id > 0),
  state TEXT NOT NULL CHECK (state IN ('asked', 'carded', 'closed', 'settled')),
  mode TEXT NOT NULL CHECK (mode IN ('record', 'test', 'live')),
  PRIMARY KEY (repository_id, pull_number),
  CHECK (close_at IS NOT NULL OR comment_id IS NULL)
) STRICT;

CREATE INDEX card_asks_author ON card_asks (author_id, state, asked_at);
CREATE INDEX card_asks_unwritten ON card_asks (mode, asked_at) WHERE comment_id IS NULL AND state <> 'settled';
CREATE INDEX card_asks_open ON card_asks (state, close_at) WHERE state <> 'settled';

CREATE TABLE card_holders (
  github_id INTEGER PRIMARY KEY CHECK (github_id > 0),
  customer_ref TEXT NOT NULL CHECK (length(customer_ref) BETWEEN 1 AND 255),
  method_ref TEXT CHECK (method_ref IS NULL OR length(method_ref) BETWEEN 1 AND 255),
  fingerprint TEXT CHECK (fingerprint IS NULL OR length(fingerprint) BETWEEN 1 AND 255),
  test_mode INTEGER NOT NULL CHECK (test_mode IN (0, 1)),
  terms_version TEXT NOT NULL CHECK (length(terms_version) BETWEEN 1 AND 100),
  agreed_at TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('active', 'failed', 'blocked', 'removed')),
  removed_at TEXT,
  CHECK (state <> 'active' OR (method_ref IS NOT NULL AND fingerprint IS NOT NULL))
) STRICT;

CREATE INDEX card_holders_ended ON card_holders (state, github_id) WHERE state <> 'active' AND method_ref IS NOT NULL;

CREATE INDEX card_holders_removed ON card_holders (removed_at) WHERE state = 'removed';

CREATE TABLE card_rejections (
  repository_id INTEGER NOT NULL CHECK (repository_id > 0),
  pull_number INTEGER NOT NULL CHECK (pull_number > 0),
  author_id INTEGER NOT NULL CHECK (author_id > 0),
  closed_by_id INTEGER CHECK (closed_by_id IS NULL OR closed_by_id > 0),
  closed_at TEXT,
  due_at TEXT,
  confirmed_at TEXT,
  outcome TEXT NOT NULL CHECK (outcome IN ('pending', 'confirmed', 'waived', 'reopened', 'landed', 'unclear', 'expired')),
  PRIMARY KEY (repository_id, pull_number),
  CHECK (outcome NOT IN ('pending', 'confirmed') OR (closed_at IS NOT NULL AND due_at IS NOT NULL)),
  CHECK (outcome <> 'confirmed' OR (confirmed_at IS NOT NULL AND closed_by_id IS NOT NULL))
) STRICT;

CREATE INDEX card_rejections_due ON card_rejections (due_at) WHERE outcome IN ('pending', 'confirmed');
CREATE INDEX card_rejections_confirmed ON card_rejections (confirmed_at) WHERE outcome = 'confirmed';
CREATE INDEX card_rejections_author ON card_rejections (author_id) WHERE outcome IN ('pending', 'confirmed');

CREATE TABLE card_charges (
  repository_id INTEGER NOT NULL CHECK (repository_id > 0),
  pull_number INTEGER NOT NULL CHECK (pull_number > 0),
  github_id INTEGER NOT NULL CHECK (github_id > 0),
  amount_minor INTEGER NOT NULL CHECK (amount_minor = 200),
  mode TEXT NOT NULL CHECK (mode IN ('record', 'test', 'live')),
  payment_ref TEXT CHECK (payment_ref IS NULL OR length(payment_ref) BETWEEN 1 AND 255),
  state TEXT NOT NULL CHECK (state IN ('recorded', 'sending', 'paid', 'failed', 'refunded', 'disputed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  method_ref TEXT CHECK (method_ref IS NULL OR length(method_ref) BETWEEN 1 AND 255),
  refund_due_at TEXT,
  refund_failed_at TEXT,
  inquired_at TEXT,
  PRIMARY KEY (repository_id, pull_number)
) STRICT;

CREATE INDEX card_charges_person ON card_charges (github_id, created_at);
