-- spec/backend/payoutHolds.md, "Story: Hold one account's payouts"
CREATE TABLE payout_holds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  github_user_id TEXT NOT NULL CHECK (length(github_user_id) BETWEEN 1 AND 20 AND github_user_id GLOB '[1-9]*' AND github_user_id NOT GLOB '*[^0-9]*'),
  source TEXT NOT NULL CHECK (source IN ('administrator', 'blocked_place', 'listed_wallet')),
  evidence TEXT NOT NULL CHECK (length(evidence) <= 128),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 10 AND 500),
  placed_by TEXT CHECK (placed_by IS NULL OR (placed_by GLOB '[1-9]*' AND placed_by NOT GLOB '*[^0-9]*')),
  placed_at TEXT NOT NULL,
  CHECK ((source = 'administrator') = (placed_by IS NOT NULL)),
  CHECK ((source = 'administrator') = (evidence = ''))
) STRICT;

CREATE INDEX payout_holds_account ON payout_holds (github_user_id, source, evidence);

CREATE TABLE payout_hold_releases (
  hold_id INTEGER PRIMARY KEY REFERENCES payout_holds (id),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 10 AND 500),
  released_by TEXT NOT NULL CHECK (released_by GLOB '[1-9]*' AND released_by NOT GLOB '*[^0-9]*'),
  released_at TEXT NOT NULL
) STRICT;

CREATE TRIGGER payout_holds_no_update BEFORE UPDATE ON payout_holds
BEGIN SELECT RAISE(ABORT, 'payout holds are permanent'); END;
CREATE TRIGGER payout_holds_no_delete BEFORE DELETE ON payout_holds
BEGIN SELECT RAISE(ABORT, 'payout holds are permanent'); END;
CREATE TRIGGER payout_hold_releases_no_update BEFORE UPDATE ON payout_hold_releases
BEGIN SELECT RAISE(ABORT, 'payout hold releases are permanent'); END;
CREATE TRIGGER payout_hold_releases_no_delete BEFORE DELETE ON payout_hold_releases
BEGIN SELECT RAISE(ABORT, 'payout hold releases are permanent'); END;

-- spec/backend/payoutHolds.md, "An administrator is told by email of each new automatic hold, of an ageing list and of a payment sender that stopped reading the holds, and never which account"
CREATE TABLE payout_hold_alerts (
  kind TEXT NOT NULL CHECK (kind IN ('holds-placed', 'list-old', 'holds-unread', 'withdrawal-stuck')),
  sent_at TEXT NOT NULL,
  through_hold INTEGER NOT NULL CHECK (through_hold >= 0),
  PRIMARY KEY (kind, sent_at)
) STRICT;

CREATE TABLE payout_hold_reads (
  network TEXT PRIMARY KEY CHECK (length(network) BETWEEN 1 AND 40),
  read_at TEXT NOT NULL
) STRICT, WITHOUT ROWID;

CREATE TABLE payout_withdrawals_stuck (
  source TEXT PRIMARY KEY CHECK (length(source) BETWEEN 1 AND 80),
  stuck INTEGER NOT NULL CHECK (stuck >= 0),
  counted_at TEXT NOT NULL
) STRICT, WITHOUT ROWID;

-- spec/settlement/payoutHoldGate.md, "A signed month is published with a held account's part closed"
ALTER TABLE monthly_reward_base_rows ADD COLUMN source_secret TEXT CHECK (source_secret IS NULL OR (length(source_secret) = 64 AND source_secret NOT GLOB '*[^0-9a-f]*'));

-- spec/backend/payoutHolds.md, "Story: Keep one copy of the Treasury list"
CREATE TABLE treasury_list (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  copy_id INTEGER NOT NULL CHECK (copy_id > 0),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  published_at TEXT NOT NULL,
  names INTEGER NOT NULL,
  aliases INTEGER NOT NULL,
  wallets INTEGER NOT NULL,
  copied_at TEXT NOT NULL,
  checked_at TEXT NOT NULL
) STRICT;

CREATE TABLE treasury_list_refused (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  names INTEGER NOT NULL CHECK (names > 0),
  aliases INTEGER NOT NULL,
  wallets INTEGER NOT NULL,
  strays INTEGER NOT NULL,
  unread_wallets INTEGER NOT NULL,
  refused_at TEXT NOT NULL,
  accepted_by TEXT CHECK (accepted_by IS NULL OR (accepted_by GLOB '[1-9]*' AND accepted_by NOT GLOB '*[^0-9]*')),
  accepted_at TEXT,
  CHECK ((accepted_by IS NULL) = (accepted_at IS NULL))
) STRICT;

CREATE TABLE treasury_list_wallets (
  copy_id INTEGER NOT NULL,
  address TEXT NOT NULL,
  ticker TEXT NOT NULL,
  entry INTEGER NOT NULL,
  PRIMARY KEY (copy_id, address)
) STRICT, WITHOUT ROWID;

CREATE TABLE treasury_list_names (
  copy_id INTEGER NOT NULL,
  position INTEGER NOT NULL,
  entry INTEGER NOT NULL,
  alias INTEGER NOT NULL CHECK (alias IN (0, 1)),
  party TEXT NOT NULL CHECK (party IN ('person', 'entity', 'vessel', 'aircraft')),
  name TEXT NOT NULL,
  countries TEXT NOT NULL,
  PRIMARY KEY (copy_id, position)
) STRICT, WITHOUT ROWID;
