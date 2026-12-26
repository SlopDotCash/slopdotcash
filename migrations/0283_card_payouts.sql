-- spec/cards/payouts.md, "An admin picks who is paid, and only that person gives bank details"
CREATE TABLE card_payees (
  repository_id INTEGER NOT NULL CHECK (repository_id > 0),
  mode TEXT NOT NULL CHECK (mode IN ('test', 'live')),
  owner_id INTEGER NOT NULL CHECK (owner_id > 0),
  github_id INTEGER NOT NULL CHECK (github_id > 0),
  login TEXT NOT NULL CHECK (length(login) BETWEEN 1 AND 100),
  set_by INTEGER NOT NULL CHECK (set_by > 0),
  set_at TEXT NOT NULL,
  changed_at TEXT NOT NULL,
  account_ref TEXT CHECK (account_ref IS NULL OR length(account_ref) BETWEEN 1 AND 255),
  method_ref TEXT CHECK (method_ref IS NULL OR length(method_ref) BETWEEN 1 AND 255),
  country TEXT CHECK (country IS NULL OR length(country) = 2),
  entity TEXT CHECK (entity IS NULL OR entity IN ('person', 'company')),
  name TEXT CHECK (name IS NULL OR length(name) BETWEEN 1 AND 500),
  state TEXT NOT NULL CHECK (state IN ('missing', 'checking', 'ready', 'barred')),
  opened_at TEXT,
  looked_at TEXT,
  PRIMARY KEY (repository_id, mode),
  CHECK (state = 'missing' OR account_ref IS NOT NULL),
  CHECK (state <> 'ready' OR (method_ref IS NOT NULL AND name IS NOT NULL AND country IS NOT NULL))
) STRICT;
CREATE UNIQUE INDEX card_payees_account ON card_payees (account_ref) WHERE account_ref IS NOT NULL;
CREATE INDEX card_payees_look ON card_payees (mode, looked_at) WHERE account_ref IS NOT NULL;

CREATE TABLE card_payee_changes (
  change_id INTEGER PRIMARY KEY,
  repository_id INTEGER NOT NULL CHECK (repository_id > 0),
  mode TEXT NOT NULL CHECK (mode IN ('test', 'live')),
  what TEXT NOT NULL CHECK (what IN ('named', 'removed', 'new-owner', 'opened', 'details')),
  github_id INTEGER NOT NULL CHECK (github_id > 0),
  account_ref TEXT,
  method_ref TEXT,
  changed_by INTEGER CHECK (changed_by IS NULL OR changed_by > 0),
  changed_at TEXT NOT NULL
) STRICT;
CREATE INDEX card_payee_changes_repository ON card_payee_changes (repository_id, change_id);
CREATE TRIGGER card_payee_changes_no_update BEFORE UPDATE ON card_payee_changes
BEGIN SELECT RAISE(ABORT, 'payee changes are permanent'); END;
CREATE TRIGGER card_payee_changes_no_delete BEFORE DELETE ON card_payee_changes
BEGIN SELECT RAISE(ABORT, 'payee changes are permanent'); END;

CREATE TRIGGER card_payees_new_owner AFTER DELETE ON card_earnings
BEGIN
  INSERT INTO card_payee_changes (repository_id, mode, what, github_id, account_ref, method_ref, changed_by, changed_at)
    SELECT repository_id, mode, 'new-owner', github_id, account_ref, method_ref, NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    FROM card_payees WHERE repository_id = OLD.repository_id;
  DELETE FROM card_payees WHERE repository_id = OLD.repository_id;
END;

-- spec/cards/payouts.md, "A payment is written down with its exact shares before anything is sent, once a month and from US$25"
CREATE TABLE card_payouts (
  payout_id TEXT PRIMARY KEY CHECK (length(payout_id) BETWEEN 1 AND 200),
  repository_id INTEGER NOT NULL CHECK (repository_id > 0),
  mode TEXT NOT NULL CHECK (mode IN ('test', 'live')),
  month TEXT NOT NULL CHECK (length(month) = 7),
  state TEXT NOT NULL CHECK (state IN ('noted', 'dropped', 'written', 'on-its-way', 'posted', 'failed', 'came-back')),
  fresh_minor INTEGER NOT NULL CHECK (fresh_minor >= 0),
  taken_off_minor INTEGER NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor = fresh_minor + taken_off_minor),
  payee_id INTEGER,
  account_ref TEXT,
  method_ref TEXT,
  waits_for TEXT CHECK (waits_for IS NULL OR waits_for IN ('share', 'disputes', 'payee', 'change', 'hold', 'name', 'tax-form')),
  payment_ref TEXT CHECK (payment_ref IS NULL OR length(payment_ref) BETWEEN 1 AND 255),
  written_at TEXT NOT NULL,
  tried_at TEXT,
  next_at TEXT,
  posted_at TEXT,
  ended_at TEXT,
  CHECK (state = 'noted' OR (amount_minor >= 2500 AND payee_id IS NOT NULL AND account_ref IS NOT NULL AND method_ref IS NOT NULL)),
  CHECK (state NOT IN ('on-its-way', 'posted', 'failed', 'came-back') OR tried_at IS NOT NULL),
  CHECK (state NOT IN ('on-its-way', 'posted', 'came-back') OR payment_ref IS NOT NULL)
) STRICT;
CREATE INDEX card_shares_ready ON card_shares (mode, ready_at) WHERE state = 'waiting';
CREATE UNIQUE INDEX card_payouts_month ON card_payouts (repository_id, mode, month) WHERE state NOT IN ('noted', 'dropped');
CREATE UNIQUE INDEX card_payouts_payment ON card_payouts (payment_ref) WHERE payment_ref IS NOT NULL;
CREATE INDEX card_payouts_due ON card_payouts (mode, next_at) WHERE state IN ('written', 'on-its-way', 'posted');
CREATE INDEX card_payouts_repository ON card_payouts (repository_id, mode, written_at);

-- spec/cards/payouts.md, "A share is in at most one payment that still counts"
CREATE TABLE card_payout_shares (
  payout_id TEXT NOT NULL REFERENCES card_payouts (payout_id),
  repository_id INTEGER NOT NULL CHECK (repository_id > 0),
  pull_number INTEGER NOT NULL CHECK (pull_number > 0),
  share_minor INTEGER NOT NULL CHECK (share_minor > 0),
  counts INTEGER NOT NULL CHECK (counts IN (0, 1)),
  PRIMARY KEY (payout_id, pull_number)
) STRICT;
CREATE UNIQUE INDEX card_payout_shares_once ON card_payout_shares (repository_id, pull_number) WHERE counts = 1;
CREATE TRIGGER card_payouts_free_shares AFTER UPDATE OF state ON card_payouts
WHEN NEW.state IN ('dropped', 'failed', 'came-back') AND OLD.state NOT IN ('dropped', 'failed', 'came-back')
BEGIN UPDATE card_payout_shares SET counts = 0 WHERE payout_id = NEW.payout_id; END;
CREATE TRIGGER card_payouts_stay_ended BEFORE UPDATE OF state ON card_payouts
WHEN OLD.state IN ('noted', 'dropped', 'failed', 'came-back') AND NEW.state <> OLD.state
BEGIN SELECT RAISE(ABORT, 'a finished payment stays finished'); END;
CREATE TRIGGER card_payouts_fixed BEFORE UPDATE OF payout_id, repository_id, mode, month, fresh_minor, taken_off_minor, amount_minor, payee_id, account_ref, method_ref ON card_payouts
BEGIN SELECT RAISE(ABORT, 'a written payment keeps its details'); END;
CREATE TRIGGER card_payouts_no_delete BEFORE DELETE ON card_payouts
BEGIN SELECT RAISE(ABORT, 'payments are permanent'); END;
CREATE TRIGGER card_payout_shares_only_free BEFORE UPDATE ON card_payout_shares
WHEN NEW.counts > OLD.counts OR NEW.share_minor <> OLD.share_minor OR NEW.repository_id <> OLD.repository_id OR NEW.pull_number <> OLD.pull_number OR NEW.payout_id <> OLD.payout_id
BEGIN SELECT RAISE(ABORT, 'a share is freed once and never changed'); END;
CREATE TRIGGER card_payout_shares_no_delete BEFORE DELETE ON card_payout_shares
BEGIN SELECT RAISE(ABORT, 'paid shares are permanent'); END;
