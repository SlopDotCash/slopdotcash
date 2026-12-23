-- spec/cards/charges.md, "Story: Charge a saved card once for a rejected pull request, and give the money back when it is due"
CREATE TABLE card_consents (
  consent_id TEXT PRIMARY KEY CHECK (length(consent_id) = 36),
  github_id INTEGER NOT NULL CHECK (github_id > 0),
  repository_id INTEGER NOT NULL CHECK (repository_id > 0),
  pull_number INTEGER NOT NULL CHECK (pull_number > 0),
  terms_version TEXT NOT NULL CHECK (length(terms_version) BETWEEN 1 AND 100),
  agreed_at TEXT NOT NULL,
  test_mode INTEGER NOT NULL CHECK (test_mode IN (0, 1)),
  session_ref TEXT CHECK (session_ref IS NULL OR length(session_ref) BETWEEN 1 AND 255),
  result TEXT NOT NULL CHECK (result IN ('open', 'saved', 'refused', 'withdrawn')),
  customer_ref TEXT CHECK (customer_ref IS NULL OR length(customer_ref) BETWEEN 1 AND 255),
  fingerprint TEXT CHECK (fingerprint IS NULL OR length(fingerprint) BETWEEN 1 AND 255),
  detach_since TEXT CHECK (detach_since IS NULL OR customer_ref IS NOT NULL)
) STRICT;

CREATE INDEX card_consents_person ON card_consents (github_id, agreed_at);
CREATE INDEX card_consents_day ON card_consents (agreed_at);
CREATE INDEX card_consents_fingerprint ON card_consents (fingerprint, test_mode) WHERE result = 'saved';
CREATE INDEX card_consents_detach ON card_consents (detach_since) WHERE detach_since IS NOT NULL;

CREATE TABLE card_refunds (
  github_id INTEGER NOT NULL CHECK (github_id > 0),
  mode TEXT NOT NULL CHECK (mode IN ('test', 'live')),
  repository_id INTEGER NOT NULL CHECK (repository_id > 0),
  pull_number INTEGER NOT NULL CHECK (pull_number > 0),
  requested_at TEXT NOT NULL,
  PRIMARY KEY (github_id, mode)
) STRICT;

CREATE TABLE card_alerts (
  day TEXT NOT NULL CHECK (length(day) = 10),
  kind TEXT NOT NULL CHECK (kind IN ('daily-limit', 'records-differ', 'refunds-waiting', 'refund-failed', 'page-limit')),
  mode TEXT NOT NULL CHECK (mode IN ('test', 'live')),
  sent_at TEXT NOT NULL,
  PRIMARY KEY (day, kind, mode)
) STRICT;

CREATE TABLE card_sends (
  repository_id INTEGER NOT NULL CHECK (repository_id > 0),
  pull_number INTEGER NOT NULL CHECK (pull_number > 0),
  mode TEXT NOT NULL CHECK (mode IN ('test', 'live')),
  first_sent_at TEXT NOT NULL,
  PRIMARY KEY (repository_id, pull_number, mode)
) STRICT;

CREATE TABLE card_locks (
  github_id INTEGER NOT NULL CHECK (github_id > 0),
  test_mode INTEGER NOT NULL CHECK (test_mode IN (0, 1)),
  repository_id INTEGER NOT NULL CHECK (repository_id > 0),
  pull_number INTEGER NOT NULL CHECK (pull_number > 0),
  looked_at TEXT NOT NULL,
  PRIMARY KEY (github_id, test_mode, repository_id, pull_number)
) STRICT;

CREATE INDEX card_locks_looked ON card_locks (looked_at, github_id);

CREATE TABLE card_clears (
  clear_id TEXT PRIMARY KEY CHECK (length(clear_id) = 36),
  github_id INTEGER NOT NULL CHECK (github_id > 0),
  test_mode INTEGER NOT NULL CHECK (test_mode IN (0, 1)),
  ended_state TEXT NOT NULL CHECK (ended_state IN ('failed', 'blocked')),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 10 AND 500),
  cleared_at TEXT NOT NULL
) STRICT;

CREATE INDEX card_clears_person ON card_clears (github_id, cleared_at);
CREATE INDEX card_charges_working ON card_charges (state, created_at);
CREATE INDEX card_charges_day ON card_charges (mode, created_at);
CREATE INDEX card_charges_payment ON card_charges (payment_ref) WHERE payment_ref IS NOT NULL;
CREATE INDEX card_charges_refund_failed ON card_charges (refund_failed_at) WHERE refund_failed_at IS NOT NULL;
