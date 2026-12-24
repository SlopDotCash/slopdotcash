-- spec/slopbot/cardGate.md, "Only a new contributor's new pull request is asked, and at most five undecided ones a person"
ALTER TABLE card_asks ADD COLUMN amount_minor INTEGER NOT NULL DEFAULT 200 CHECK (amount_minor IN (200, 500));
ALTER TABLE card_asks ADD COLUMN share_told INTEGER NOT NULL DEFAULT 0 CHECK (share_told IN (0, 1));
ALTER TABLE card_asks ADD COLUMN merged_at TEXT;

-- spec/cards/charges.md, "One statement claims a charge, and it needs a fresh confirmation, a real ask and an active card of the same mode"
ALTER TABLE card_sends ADD COLUMN amount_minor INTEGER NOT NULL DEFAULT 200 CHECK (amount_minor IN (200, 500));

CREATE TABLE card_charges_0279_copy AS SELECT * FROM card_charges;
DROP TABLE card_charges;
CREATE TABLE card_charges (
  repository_id INTEGER NOT NULL CHECK (repository_id > 0),
  pull_number INTEGER NOT NULL CHECK (pull_number > 0),
  github_id INTEGER NOT NULL CHECK (github_id > 0),
  amount_minor INTEGER NOT NULL CHECK (amount_minor IN (200, 500)),
  mode TEXT NOT NULL CHECK (mode IN ('record', 'test', 'live')),
  payment_ref TEXT CHECK (payment_ref IS NULL OR length(payment_ref) BETWEEN 1 AND 255),
  state TEXT NOT NULL CHECK (state IN ('recorded', 'sending', 'paid', 'failed', 'refunded', 'disputed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  method_ref TEXT CHECK (method_ref IS NULL OR length(method_ref) BETWEEN 1 AND 255),
  refund_due_at TEXT,
  refund_failed_at TEXT,
  inquired_at TEXT,
  disputed_at TEXT,
  PRIMARY KEY (repository_id, pull_number)
) STRICT;
INSERT INTO card_charges (repository_id, pull_number, github_id, amount_minor, mode, payment_ref, state, created_at, updated_at, method_ref, refund_due_at, refund_failed_at, inquired_at, disputed_at)
SELECT repository_id, pull_number, github_id, amount_minor, mode, payment_ref, state, created_at, updated_at, method_ref, refund_due_at, refund_failed_at, inquired_at,
  CASE state WHEN 'disputed' THEN updated_at END FROM card_charges_0279_copy;
DROP TABLE card_charges_0279_copy;
CREATE INDEX card_charges_person ON card_charges (github_id, created_at);
CREATE INDEX card_charges_working ON card_charges (state, created_at);
CREATE INDEX card_charges_day ON card_charges (mode, created_at);
CREATE INDEX card_charges_payment ON card_charges (payment_ref) WHERE payment_ref IS NOT NULL;
CREATE INDEX card_charges_refund_failed ON card_charges (refund_failed_at) WHERE refund_failed_at IS NOT NULL;

-- spec/cards/shares.md, "Only a repository's admin opts in, and an opt-in ends with the owner"
CREATE TABLE card_earnings (
  repository_id INTEGER PRIMARY KEY CHECK (repository_id > 0),
  owner_id INTEGER NOT NULL CHECK (owner_id > 0),
  opted_in_by INTEGER CHECK (opted_in_by IS NULL OR opted_in_by > 0),
  opted_in_at TEXT,
  terms_version TEXT CHECK (terms_version IS NULL OR length(terms_version) BETWEEN 1 AND 100),
  repository_created_at TEXT,
  outside_people INTEGER CHECK (outside_people IS NULL OR outside_people >= 0),
  checked_at TEXT,
  unread_at TEXT,
  people_seen TEXT,
  CHECK ((opted_in_by IS NULL) = (opted_in_at IS NULL) AND (opted_in_by IS NULL) = (terms_version IS NULL))
) STRICT;

CREATE TABLE card_earning_acceptances (
  acceptance_id INTEGER PRIMARY KEY,
  repository_id INTEGER NOT NULL CHECK (repository_id > 0),
  owner_id INTEGER NOT NULL CHECK (owner_id > 0),
  terms_version TEXT NOT NULL CHECK (length(terms_version) BETWEEN 1 AND 100),
  admin_id INTEGER NOT NULL CHECK (admin_id > 0),
  admin_login TEXT NOT NULL CHECK (length(admin_login) BETWEEN 1 AND 100),
  accepted_at TEXT NOT NULL
) STRICT;
CREATE INDEX card_earning_acceptances_repository ON card_earning_acceptances (repository_id, acceptance_id);
CREATE TRIGGER card_earning_acceptances_no_update BEFORE UPDATE ON card_earning_acceptances
BEGIN SELECT RAISE(ABORT, 'accepted maintainer terms are permanent'); END;
CREATE TRIGGER card_earning_acceptances_no_delete BEFORE DELETE ON card_earning_acceptances
BEGIN SELECT RAISE(ABORT, 'accepted maintainer terms are permanent'); END;

-- spec/cards/shares.md, "Shares are recorded in a step of their own, once, and never on a guessed fee"
CREATE TABLE card_shares (
  repository_id INTEGER NOT NULL CHECK (repository_id > 0),
  pull_number INTEGER NOT NULL CHECK (pull_number > 0),
  mode TEXT NOT NULL CHECK (mode IN ('test', 'live')),
  gross_minor INTEGER NOT NULL CHECK (gross_minor IN (200, 500)),
  fee_minor INTEGER NOT NULL CHECK (fee_minor >= 0),
  share_minor INTEGER NOT NULL CHECK (share_minor >= 0),
  state TEXT NOT NULL CHECK (state IN ('waiting', 'cancelled', 'none')),
  reason TEXT CHECK (reason IS NULL OR reason IN ('old-price', 'not-told', 'linked', 'paused', 'cap', 'nothing-left')),
  month TEXT NOT NULL CHECK (length(month) = 7),
  recorded_at TEXT NOT NULL,
  ready_at TEXT,
  PRIMARY KEY (repository_id, pull_number),
  CHECK ((state = 'none') = (reason IS NOT NULL) AND (state = 'none') = (share_minor = 0) AND (state = 'none') = (ready_at IS NULL))
) STRICT;
