-- spec/fees/projectPayments.md, "Story: Pay each project its part once, and never use that money for anything else"
CREATE TABLE project_payments (
  id INTEGER PRIMARY KEY CHECK (id > 0),
  repository_id INTEGER NOT NULL CHECK (repository_id > 0),
  network TEXT NOT NULL CHECK (network IN ('base-mainnet', 'robinhood-mainnet')),
  month TEXT NOT NULL CHECK (length(month) = 7 AND month GLOB '20[0-9][0-9]-[01][0-9]'),
  part INTEGER NOT NULL CHECK (part > 0),
  token TEXT NOT NULL CHECK (length(token) = 42 AND token GLOB '0x*' AND substr(token, 3) NOT GLOB '*[^0-9a-f]*'),
  fee_wallet TEXT NOT NULL CHECK (length(fee_wallet) = 42 AND fee_wallet GLOB '0x*' AND substr(fee_wallet, 3) NOT GLOB '*[^0-9a-f]*'),
  wallet TEXT NOT NULL CHECK (length(wallet) = 42 AND wallet GLOB '0x*' AND substr(wallet, 3) NOT GLOB '*[^0-9a-f]*'),
  person_id INTEGER NOT NULL CHECK (person_id > 0),
  amount INTEGER NOT NULL CHECK (amount > 0 AND amount <= 500000000),
  phase TEXT NOT NULL CHECK (phase IN ('recorded', 'sent', 'paid', 'failed', 'dropped')),
  recorded_at TEXT NOT NULL,
  looked_at TEXT,
  reason TEXT CHECK (reason IS NULL OR length(reason) <= 500),
  evm_nonce INTEGER CHECK (evm_nonce IS NULL OR evm_nonce >= 0),
  tx_id TEXT UNIQUE CHECK (tx_id IS NULL OR (length(tx_id) = 66 AND tx_id GLOB '0x*' AND substr(tx_id, 3) NOT GLOB '*[^0-9a-f]*')),
  raw_tx TEXT CHECK (raw_tx IS NULL OR raw_tx GLOB '0x*'),
  native_gas_id TEXT UNIQUE REFERENCES fee_native_gas(id),
  signed_at TEXT,
  missing_since TEXT,
  settled_at TEXT,
  CHECK (wallet <> fee_wallet AND wallet <> token),
  CHECK ((phase IN ('sent', 'paid', 'failed')) = (tx_id IS NOT NULL)),
  CHECK ((tx_id IS NULL) = (raw_tx IS NULL) AND (tx_id IS NULL) = (evm_nonce IS NULL) AND (tx_id IS NULL) = (native_gas_id IS NULL) AND (tx_id IS NULL) = (signed_at IS NULL)),
  CHECK ((phase IN ('paid', 'failed', 'dropped')) = (settled_at IS NOT NULL))
) STRICT;

CREATE UNIQUE INDEX project_payments_month ON project_payments (repository_id, network, month, part) WHERE phase NOT IN ('failed', 'dropped');
CREATE UNIQUE INDEX project_payments_on_its_way ON project_payments (network) WHERE phase = 'sent';
CREATE INDEX project_payments_waiting ON project_payments (network, phase, looked_at);
CREATE INDEX project_payments_signed ON project_payments (signed_at) WHERE signed_at IS NOT NULL;

CREATE TABLE project_payment_deposits (
  payment_id INTEGER NOT NULL REFERENCES project_payments(id),
  network TEXT NOT NULL,
  deposit_id INTEGER NOT NULL CHECK (deposit_id > 0),
  part INTEGER NOT NULL CHECK (part > 0),
  holds INTEGER NOT NULL DEFAULT 1 CHECK (holds IN (0, 1)),
  PRIMARY KEY (payment_id, network, deposit_id)
) STRICT;

CREATE UNIQUE INDEX project_payment_deposits_once ON project_payment_deposits (network, deposit_id) WHERE holds = 1;

CREATE TRIGGER project_payments_start BEFORE INSERT ON project_payments
WHEN NEW.phase <> 'recorded'
BEGIN SELECT RAISE(ABORT, 'a project payment starts recorded'); END;

CREATE TRIGGER project_payment_deposits_due BEFORE INSERT ON project_payment_deposits
WHEN NEW.holds <> 1 OR NOT EXISTS (
  SELECT 1 FROM project_payments p
    JOIN submission_fee_deposits d ON d.network = NEW.network AND d.deposit_id = NEW.deposit_id
    JOIN card_deposits c ON c.item = d.item AND c.paid_network = d.network AND c.paid_deposit_id = d.deposit_id AND lower(c.kept_to) = lower(d.kept_to)
  WHERE p.id = NEW.payment_id AND p.phase = 'recorded'
    AND d.state = 'kept' AND d.accepted = 1 AND d.finalized_at IS NOT NULL AND d.resolve_tx IS NOT NULL
    AND d.resolved_at < p.month || '-01'
    AND lower(d.kept_to) = p.fee_wallet AND lower(d.token) = p.token
    AND d.network GLOB (CASE p.network WHEN 'base-mainnet' THEN 'base-split*' ELSE 'robinhood-split*' END)
    AND c.shared = 1 AND c.repository_id = p.repository_id
    AND NEW.part = CAST(d.amount AS INTEGER) * 7500 / 10000
)
BEGIN SELECT RAISE(ABORT, 'a project payment names only kept deposits whose part is due to that project'); END;

CREATE TRIGGER project_payment_deposits_freed BEFORE UPDATE ON project_payment_deposits
WHEN NEW.payment_id IS NOT OLD.payment_id OR NEW.network IS NOT OLD.network OR NEW.deposit_id IS NOT OLD.deposit_id OR NEW.part IS NOT OLD.part
  OR NOT (OLD.holds = 1 AND NEW.holds = 0 AND EXISTS (SELECT 1 FROM project_payments WHERE id = OLD.payment_id AND phase IN ('failed', 'dropped')))
BEGIN SELECT RAISE(ABORT, 'a deposit leaves a project payment only when it failed or was dropped'); END;

CREATE TRIGGER project_payment_deposits_no_delete BEFORE DELETE ON project_payment_deposits
BEGIN SELECT RAISE(ABORT, 'project payment deposits are permanent'); END;

CREATE TRIGGER project_payments_forward BEFORE UPDATE ON project_payments
WHEN NEW.id IS NOT OLD.id OR NEW.repository_id IS NOT OLD.repository_id OR NEW.network IS NOT OLD.network OR NEW.month IS NOT OLD.month
  OR NEW.part IS NOT OLD.part OR NEW.token IS NOT OLD.token OR NEW.fee_wallet IS NOT OLD.fee_wallet OR NEW.wallet IS NOT OLD.wallet
  OR NEW.person_id IS NOT OLD.person_id OR NEW.amount IS NOT OLD.amount OR NEW.recorded_at IS NOT OLD.recorded_at
  OR (OLD.tx_id IS NOT NULL AND (NEW.tx_id IS NOT OLD.tx_id OR NEW.raw_tx IS NOT OLD.raw_tx OR NEW.evm_nonce IS NOT OLD.evm_nonce
    OR NEW.native_gas_id IS NOT OLD.native_gas_id OR NEW.signed_at IS NOT OLD.signed_at))
  OR OLD.phase IN ('paid', 'failed', 'dropped')
  OR (OLD.phase = 'recorded' AND NEW.phase NOT IN ('recorded', 'sent', 'dropped'))
  OR (OLD.phase = 'sent' AND NEW.phase NOT IN ('sent', 'paid', 'failed'))
BEGIN SELECT RAISE(ABORT, 'a project payment changes only its progress, forward'); END;

CREATE TRIGGER project_payments_signed_whole BEFORE UPDATE ON project_payments
WHEN OLD.phase = 'recorded' AND NEW.phase = 'sent' AND (
  NEW.amount IS NOT (SELECT SUM(part) FROM project_payment_deposits WHERE payment_id = NEW.id AND holds = 1)
  OR NEW.amount + (SELECT COALESCE(SUM(amount), 0) FROM project_payments WHERE substr(signed_at, 1, 10) = substr(NEW.signed_at, 1, 10)) > 500000000)
BEGIN SELECT RAISE(ABORT, 'a project payment is the sum of its deposits and fits the day'); END;

CREATE TRIGGER project_payments_free AFTER UPDATE ON project_payments
WHEN NEW.phase IN ('failed', 'dropped') AND OLD.phase NOT IN ('failed', 'dropped')
BEGIN UPDATE project_payment_deposits SET holds = 0 WHERE payment_id = NEW.id AND holds = 1; END;

CREATE TRIGGER project_payments_no_delete BEFORE DELETE ON project_payments
BEGIN SELECT RAISE(ABORT, 'project payments are permanent'); END;

CREATE TABLE project_payment_alerts (
  day TEXT NOT NULL CHECK (day GLOB '20[0-9][0-9]-[01][0-9]-[0-3][0-9]'),
  kind TEXT NOT NULL CHECK (kind IN ('payment-mismatch', 'payment-held', 'payment-failed', 'payment-waiting')),
  network TEXT NOT NULL CHECK (network IN ('base-mainnet', 'robinhood-mainnet')),
  sent_at TEXT NOT NULL,
  PRIMARY KEY (day, kind, network)
) STRICT;

CREATE TABLE payee_payments (
  rail TEXT NOT NULL CHECK (rail IN ('base', 'robinhood', 'stripe')),
  payment TEXT NOT NULL CHECK (length(payment) BETWEEN 1 AND 100),
  returned INTEGER NOT NULL DEFAULT 0 CHECK (returned IN (0, 1)),
  person_id INTEGER NOT NULL CHECK (person_id > 0),
  repository_id INTEGER NOT NULL CHECK (repository_id > 0),
  amount_micro INTEGER NOT NULL CHECK (amount_micro <> 0 AND (amount_micro < 0) = (returned = 1)),
  paid_at TEXT NOT NULL CHECK (paid_at GLOB '20[0-9][0-9]-[01][0-9]-[0-3][0-9]T*Z'),
  returned_at TEXT CHECK (returned_at IS NULL OR returned_at GLOB '20[0-9][0-9]-[01][0-9]-[0-3][0-9]T*Z'),
  CHECK ((returned = 1) = (returned_at IS NOT NULL)),
  PRIMARY KEY (rail, payment, returned)
) STRICT;

CREATE INDEX payee_payments_person ON payee_payments (person_id, paid_at);

CREATE TRIGGER payee_payments_taken_back BEFORE INSERT ON payee_payments
WHEN NEW.returned = 1 AND NOT EXISTS (SELECT 1 FROM payee_payments p WHERE p.rail = NEW.rail AND p.payment = NEW.payment AND p.returned = 0
  AND p.person_id = NEW.person_id AND p.repository_id = NEW.repository_id AND p.amount_micro = -NEW.amount_micro AND p.paid_at = NEW.paid_at)
BEGIN SELECT RAISE(ABORT, 'only a payment that was made can be taken back, whole'); END;

CREATE TRIGGER payee_payments_no_update BEFORE UPDATE ON payee_payments
BEGIN SELECT RAISE(ABORT, 'payee payments are permanent'); END;
CREATE TRIGGER payee_payments_no_delete BEFORE DELETE ON payee_payments
BEGIN SELECT RAISE(ABORT, 'payee payments are permanent'); END;

-- spec/backend/taxForms.md, "An administrator is told once a day that a payment waits for a tax form"
CREATE TABLE payee_tax_alerts (
  day TEXT PRIMARY KEY CHECK (day GLOB '20[0-9][0-9]-[01][0-9]-[0-3][0-9]'),
  sent_at TEXT NOT NULL
) STRICT;
