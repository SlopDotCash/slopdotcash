-- spec/slopbot/cardDeposits.md, "Story: Pay a refundable stablecoin deposit instead of saving a card"
CREATE TABLE card_wallets (
  repository_id INTEGER PRIMARY KEY CHECK (repository_id > 0),
  address TEXT NOT NULL CHECK (length(address) = 42 AND address GLOB '0x*' AND address = lower(address)),
  set_by INTEGER NOT NULL CHECK (set_by > 0),
  set_at TEXT NOT NULL
) STRICT;

CREATE TABLE card_wallet_changes (
  change_id INTEGER PRIMARY KEY,
  repository_id INTEGER NOT NULL CHECK (repository_id > 0),
  old_address TEXT,
  new_address TEXT,
  changed_by INTEGER CHECK (changed_by IS NULL OR changed_by > 0),
  changed_at TEXT NOT NULL,
  CHECK (old_address IS NOT new_address)
) STRICT;

CREATE INDEX card_wallet_changes_repository ON card_wallet_changes (repository_id, change_id);

CREATE TRIGGER card_wallet_changes_no_update BEFORE UPDATE ON card_wallet_changes
BEGIN SELECT RAISE(ABORT, 'wallet changes are permanent'); END;
CREATE TRIGGER card_wallet_changes_no_delete BEFORE DELETE ON card_wallet_changes
BEGIN SELECT RAISE(ABORT, 'wallet changes are permanent'); END;

CREATE TABLE card_deposits (
  repository_id INTEGER NOT NULL CHECK (repository_id > 0),
  pull_number INTEGER NOT NULL CHECK (pull_number > 0),
  author_id INTEGER NOT NULL CHECK (author_id > 0),
  item TEXT NOT NULL UNIQUE CHECK (length(item) = 66 AND item GLOB '0x*' AND item = lower(item)),
  kept_to TEXT NOT NULL CHECK (length(kept_to) = 42 AND kept_to GLOB '0x*' AND kept_to = lower(kept_to)),
  shared INTEGER NOT NULL CHECK (shared IN (0, 1)),
  asked_at TEXT NOT NULL,
  paid_at TEXT,
  paid_network TEXT CHECK (paid_network IS NULL OR (length(paid_network) BETWEEN 7 AND 40 AND paid_network GLOB '[a-z]*-split*' AND paid_network NOT GLOB '*[^a-z0-9-]*')),
  paid_deposit_id INTEGER CHECK (paid_deposit_id IS NULL OR paid_deposit_id > 0),
  outcome TEXT CHECK (outcome IS NULL OR outcome IN ('refund_due', 'kept_due', 'refunded', 'kept')),
  outcome_at TEXT,
  PRIMARY KEY (repository_id, pull_number),
  CHECK ((paid_at IS NULL) = (paid_network IS NULL) AND (paid_at IS NULL) = (paid_deposit_id IS NULL)),
  CHECK ((outcome IS NULL) = (outcome_at IS NULL)),
  CHECK (outcome IS NULL OR paid_at IS NOT NULL)
) STRICT;

CREATE UNIQUE INDEX card_deposits_paid ON card_deposits (paid_network, paid_deposit_id) WHERE paid_network IS NOT NULL;
CREATE INDEX card_deposits_waiting ON card_deposits (paid_at) WHERE paid_at IS NOT NULL AND outcome IS NULL;
CREATE INDEX card_deposits_month ON card_deposits (repository_id, outcome_at) WHERE shared = 1 AND paid_at IS NOT NULL;
