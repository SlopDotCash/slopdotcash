-- spec/cards/payouts.md, "An admin picks who is paid, and only that person gives bank details"
CREATE TABLE card_payees (
  repository_id INTEGER NOT NULL CHECK (repository_id > 0),
  mode TEXT NOT NULL CHECK (mode IN ('test', 'live')),
  owner_id INTEGER NOT NULL CHECK (owner_id > 0),
  github_id INTEGER NOT NULL CHECK (github_id > 0),
  login TEXT NOT NULL CHECK (length(login) BETWEEN 1 AND 100),
  set_by INTEGER NOT NULL CHECK (set_by > 0),
  set_at TEXT NOT NULL,
  PRIMARY KEY (repository_id, mode)
) STRICT;
CREATE INDEX card_payees_person ON card_payees (mode, github_id);

CREATE TABLE card_payee_accounts (
  github_id INTEGER NOT NULL CHECK (github_id > 0),
  mode TEXT NOT NULL CHECK (mode IN ('test', 'live')),
  account_ref TEXT NOT NULL UNIQUE CHECK (length(account_ref) BETWEEN 1 AND 255),
  method_ref TEXT CHECK (method_ref IS NULL OR length(method_ref) BETWEEN 1 AND 255),
  country TEXT NOT NULL CHECK (length(country) = 2),
  entity TEXT NOT NULL CHECK (entity IN ('person', 'company')),
  name TEXT CHECK (name IS NULL OR length(name) BETWEEN 1 AND 500),
  state TEXT NOT NULL CHECK (state IN ('missing', 'checking', 'ready', 'barred')),
  name_check TEXT NOT NULL DEFAULT 'unread' CHECK (name_check IN ('clear', 'held', 'unread')),
  name_undecided INTEGER NOT NULL DEFAULT 0 CHECK (name_undecided >= 0),
  name_checked_at TEXT,
  changed_at TEXT NOT NULL,
  opened_at TEXT NOT NULL,
  looked_at TEXT NOT NULL,
  PRIMARY KEY (github_id, mode),
  CHECK (state <> 'ready' OR (method_ref IS NOT NULL AND name IS NOT NULL))
) STRICT;
CREATE INDEX card_payee_accounts_looked ON card_payee_accounts (mode, looked_at);
CREATE INDEX card_payee_accounts_opened ON card_payee_accounts (mode, opened_at);

CREATE TABLE card_payee_changes (
  change_id INTEGER PRIMARY KEY,
  repository_id INTEGER CHECK (repository_id IS NULL OR repository_id > 0),
  mode TEXT NOT NULL CHECK (mode IN ('test', 'live')),
  what TEXT NOT NULL CHECK (what IN ('named', 'confirmed', 'removed', 'new-owner', 'opened', 'details')),
  github_id INTEGER NOT NULL CHECK (github_id > 0),
  account_ref TEXT,
  method_ref TEXT,
  changed_by INTEGER CHECK (changed_by IS NULL OR changed_by > 0),
  changed_at TEXT NOT NULL
) STRICT;
CREATE INDEX card_payee_changes_person ON card_payee_changes (github_id, changed_at);
CREATE TRIGGER card_payee_changes_no_update BEFORE UPDATE ON card_payee_changes
BEGIN SELECT RAISE(ABORT, 'payee changes are permanent'); END;
CREATE TRIGGER card_payee_changes_no_delete BEFORE DELETE ON card_payee_changes
BEGIN SELECT RAISE(ABORT, 'payee changes are permanent'); END;

CREATE TRIGGER card_payees_new_owner AFTER DELETE ON card_earnings
BEGIN
  INSERT INTO card_payee_changes (repository_id, mode, what, github_id, changed_by, changed_at)
    SELECT repository_id, mode, 'new-owner', github_id, NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    FROM card_payees WHERE repository_id = OLD.repository_id;
  DELETE FROM card_payees WHERE repository_id = OLD.repository_id;
END;

-- spec/cards/payouts.md, "The admin who named the payee is still one, or a current admin confirms the payee"
CREATE TABLE card_payee_admins (
  repository_id INTEGER NOT NULL CHECK (repository_id > 0),
  github_id INTEGER NOT NULL CHECK (github_id > 0),
  still_admin INTEGER NOT NULL CHECK (still_admin IN (0, 1)),
  read_at TEXT NOT NULL,
  PRIMARY KEY (repository_id, github_id)
) STRICT;

-- spec/cards/payouts.md, "A tax form counts once an administrator recorded it, under the same name and before it expires"
CREATE TABLE card_tax_forms (
  form_id INTEGER PRIMARY KEY,
  github_id INTEGER NOT NULL CHECK (github_id > 0),
  kind TEXT NOT NULL CHECK (length(kind) BETWEEN 1 AND 40),
  for_name TEXT NOT NULL CHECK (length(for_name) BETWEEN 1 AND 500),
  signed_on TEXT NOT NULL CHECK (length(signed_on) = 10),
  expires_on TEXT CHECK (expires_on IS NULL OR length(expires_on) = 10),
  recorded_by TEXT NOT NULL CHECK (length(recorded_by) BETWEEN 1 AND 100),
  recorded_at TEXT NOT NULL
) STRICT;
CREATE INDEX card_tax_forms_person ON card_tax_forms (github_id, form_id);
CREATE TRIGGER card_tax_forms_no_update BEFORE UPDATE ON card_tax_forms
BEGIN SELECT RAISE(ABORT, 'tax form records are permanent'); END;
CREATE TRIGGER card_tax_forms_no_delete BEFORE DELETE ON card_tax_forms
BEGIN SELECT RAISE(ABORT, 'tax form records are permanent'); END;

-- spec/cards/payouts.md, "A payee's name is compared with the US Treasury's list, and a possible match waits for an administrator"
CREATE TABLE card_name_decisions (
  decision_id INTEGER PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 500),
  entry_id TEXT NOT NULL CHECK (length(entry_id) BETWEEN 1 AND 100),
  decision TEXT NOT NULL CHECK (decision IN ('another-person', 'listed')),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 10 AND 500),
  decided_by INTEGER NOT NULL CHECK (decided_by > 0),
  decided_at TEXT NOT NULL
) STRICT;
CREATE INDEX card_name_decisions_name ON card_name_decisions (name, decision_id);
CREATE TRIGGER card_name_decisions_no_update BEFORE UPDATE ON card_name_decisions
BEGIN SELECT RAISE(ABORT, 'name decisions are permanent'); END;
CREATE TRIGGER card_name_decisions_no_delete BEFORE DELETE ON card_name_decisions
BEGIN SELECT RAISE(ABORT, 'name decisions are permanent'); END;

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
  waits_for TEXT CHECK (waits_for IS NULL OR waits_for IN ('share', 'disputes', 'admin', 'admin-unread', 'payee', 'change', 'hold', 'name', 'tax-form', 'total')),
  payment_ref TEXT CHECK (payment_ref IS NULL OR length(payment_ref) BETWEEN 1 AND 255),
  written_at TEXT NOT NULL,
  tried_at TEXT,
  from_account TEXT CHECK (from_account IS NULL OR length(from_account) BETWEEN 1 AND 255),
  refused_at TEXT,
  failure_reason TEXT CHECK (failure_reason IS NULL OR length(failure_reason) BETWEEN 1 AND 80),
  next_at TEXT,
  posted_at TEXT,
  ended_at TEXT,
  told_at TEXT,
  CHECK (tried_at IS NULL OR from_account IS NOT NULL),
  CHECK (state = 'noted' OR (amount_minor >= 2500 AND payee_id IS NOT NULL AND account_ref IS NOT NULL AND method_ref IS NOT NULL)),
  CHECK (state NOT IN ('on-its-way', 'posted', 'failed', 'came-back') OR tried_at IS NOT NULL),
  CHECK (state NOT IN ('on-its-way', 'posted', 'came-back') OR payment_ref IS NOT NULL)
) STRICT;
CREATE INDEX card_shares_ready ON card_shares (mode, ready_at) WHERE state = 'waiting';
CREATE UNIQUE INDEX card_payouts_month ON card_payouts (repository_id, mode, month) WHERE state NOT IN ('noted', 'dropped');
CREATE UNIQUE INDEX card_payouts_payment ON card_payouts (payment_ref) WHERE payment_ref IS NOT NULL;
CREATE INDEX card_payouts_due ON card_payouts (mode, next_at) WHERE state IN ('written', 'on-its-way', 'posted');
CREATE INDEX card_payouts_unsent ON card_payouts (mode, tried_at) WHERE state = 'written';
CREATE INDEX card_payouts_untold ON card_payouts (mode, ended_at) WHERE told_at IS NULL AND state IN ('failed', 'came-back', 'dropped');
CREATE INDEX card_payouts_open_person ON card_payouts (payee_id) WHERE mode = 'live' AND state IN ('written', 'on-its-way');
CREATE INDEX card_payouts_account ON card_payouts (account_ref);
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
CREATE TRIGGER card_payouts_one_account BEFORE UPDATE OF from_account ON card_payouts
WHEN OLD.from_account IS NOT NULL AND NEW.from_account IS NOT OLD.from_account
BEGIN SELECT RAISE(ABORT, 'a tried payment keeps the account it is paid from'); END;
CREATE TRIGGER card_payouts_no_delete BEFORE DELETE ON card_payouts
BEGIN SELECT RAISE(ABORT, 'payments are permanent'); END;
CREATE TRIGGER card_payout_shares_only_free BEFORE UPDATE ON card_payout_shares
WHEN NEW.counts > OLD.counts OR NEW.share_minor <> OLD.share_minor OR NEW.repository_id <> OLD.repository_id OR NEW.pull_number <> OLD.pull_number OR NEW.payout_id <> OLD.payout_id
BEGIN SELECT RAISE(ABORT, 'a share is freed once and never changed'); END;
CREATE TRIGGER card_payout_shares_no_delete BEFORE DELETE ON card_payout_shares
BEGIN SELECT RAISE(ABORT, 'paid shares are permanent'); END;
