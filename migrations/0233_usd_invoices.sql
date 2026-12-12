-- spec/settlement/usdInvoices.md, "Each invoice moves strictly forward across Issued, PaidAwaitingFunding, VaultFunded, RefundRequested, Refunded or Voided"; spec/settlement/usdInvoices.md, "Public attribution lists only VaultFunded invoices and omits all secret payment references"
CREATE TABLE usd_invoices (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id INTEGER NOT NULL UNIQUE CHECK (id > 0),
  invoice_number TEXT NOT NULL UNIQUE CHECK (length(invoice_number) BETWEEN 1 AND 80),
  project_id TEXT NOT NULL CHECK (length(project_id) BETWEEN 1 AND 80),
  programme_kind TEXT NOT NULL CHECK (length(programme_kind) BETWEEN 1 AND 80),
  funder_name TEXT NOT NULL CHECK (length(funder_name) BETWEEN 1 AND 120),
  funder_url TEXT CHECK (funder_url IS NULL OR (funder_url LIKE 'https://%' AND length(funder_url) <= 200)),
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency = 'USD'),
  gap_limit_seconds INTEGER NOT NULL CHECK (gap_limit_seconds > 0),
  status TEXT NOT NULL CHECK (status IN ('issued', 'voided', 'paid_awaiting_funding', 'vault_funded', 'refund_requested', 'refunded')),
  issued_by_github_id TEXT NOT NULL CHECK (issued_by_github_id GLOB '[1-9]*' AND issued_by_github_id NOT GLOB '*[^0-9]*' AND length(issued_by_github_id) <= 16),
  issued_at TEXT NOT NULL CHECK (length(issued_at) = 24 AND issued_at LIKE '____-__-__T__:__:__.___Z'),
  paid_at TEXT CHECK (paid_at IS NULL OR (length(paid_at) = 24 AND paid_at LIKE '____-__-__T__:__:__.___Z')),
  funding_deadline_at TEXT CHECK (funding_deadline_at IS NULL OR (length(funding_deadline_at) = 24 AND funding_deadline_at LIKE '____-__-__T__:__:__.___Z')),
  payment_ref_sha256 TEXT CHECK (payment_ref_sha256 IS NULL OR (length(payment_ref_sha256) = 64 AND payment_ref_sha256 NOT GLOB '*[^0-9a-f]*')),
  deposit_network TEXT CHECK (deposit_network IS NULL OR length(deposit_network) BETWEEN 1 AND 64),
  deposit_vault TEXT CHECK (deposit_vault IS NULL OR length(deposit_vault) BETWEEN 1 AND 64),
  deposit_transaction_id TEXT CHECK (deposit_transaction_id IS NULL OR length(deposit_transaction_id) BETWEEN 1 AND 128),
  deposit_event_index INTEGER CHECK (deposit_event_index IS NULL OR deposit_event_index >= 0),
  refund_ref_sha256 TEXT CHECK (refund_ref_sha256 IS NULL OR (length(refund_ref_sha256) = 64 AND refund_ref_sha256 NOT GLOB '*[^0-9a-f]*')),
  resolved_at TEXT CHECK (resolved_at IS NULL OR (length(resolved_at) = 24 AND resolved_at LIKE '____-__-__T__:__:__.___Z')),
  CHECK (
    (status = 'issued' AND paid_at IS NULL AND funding_deadline_at IS NULL AND payment_ref_sha256 IS NULL
      AND deposit_network IS NULL AND deposit_vault IS NULL AND deposit_transaction_id IS NULL AND deposit_event_index IS NULL
      AND refund_ref_sha256 IS NULL AND resolved_at IS NULL)
    OR (status = 'voided' AND paid_at IS NULL AND funding_deadline_at IS NULL AND payment_ref_sha256 IS NULL
      AND deposit_network IS NULL AND deposit_vault IS NULL AND deposit_transaction_id IS NULL AND deposit_event_index IS NULL
      AND refund_ref_sha256 IS NULL AND resolved_at IS NOT NULL)
    OR (status = 'paid_awaiting_funding' AND paid_at IS NOT NULL AND funding_deadline_at IS NOT NULL AND payment_ref_sha256 IS NOT NULL
      AND deposit_network IS NULL AND deposit_vault IS NULL AND deposit_transaction_id IS NULL AND deposit_event_index IS NULL
      AND refund_ref_sha256 IS NULL AND resolved_at IS NULL)
    OR (status = 'vault_funded' AND paid_at IS NOT NULL AND funding_deadline_at IS NOT NULL AND payment_ref_sha256 IS NOT NULL
      AND deposit_network IS NOT NULL AND deposit_vault IS NOT NULL AND deposit_transaction_id IS NOT NULL AND deposit_event_index IS NOT NULL
      AND refund_ref_sha256 IS NULL AND resolved_at IS NOT NULL)
    OR (status = 'refund_requested' AND paid_at IS NOT NULL AND funding_deadline_at IS NOT NULL AND payment_ref_sha256 IS NOT NULL
      AND deposit_network IS NULL AND deposit_vault IS NULL AND deposit_transaction_id IS NULL AND deposit_event_index IS NULL
      AND refund_ref_sha256 IS NULL AND resolved_at IS NULL)
    OR (status = 'refunded' AND paid_at IS NOT NULL AND funding_deadline_at IS NOT NULL AND payment_ref_sha256 IS NOT NULL
      AND deposit_network IS NULL AND deposit_vault IS NULL AND deposit_transaction_id IS NULL AND deposit_event_index IS NULL
      AND refund_ref_sha256 IS NOT NULL AND resolved_at IS NOT NULL)
  )
) STRICT;

CREATE UNIQUE INDEX usd_invoices_unique_deposit
  ON usd_invoices(deposit_network, deposit_transaction_id, deposit_event_index)
  WHERE deposit_transaction_id IS NOT NULL;

CREATE INDEX usd_invoices_by_project_status ON usd_invoices(project_id, status, resolved_at DESC);

CREATE TRIGGER usd_invoices_monotonic_update BEFORE UPDATE ON usd_invoices
WHEN OLD.seq <> NEW.seq
  OR OLD.id <> NEW.id
  OR OLD.invoice_number <> NEW.invoice_number
  OR OLD.project_id <> NEW.project_id
  OR OLD.programme_kind <> NEW.programme_kind
  OR OLD.funder_name <> NEW.funder_name
  OR OLD.funder_url IS NOT NEW.funder_url
  OR OLD.amount_cents <> NEW.amount_cents
  OR OLD.currency <> NEW.currency
  OR OLD.gap_limit_seconds <> NEW.gap_limit_seconds
  OR OLD.issued_by_github_id <> NEW.issued_by_github_id
  OR OLD.issued_at <> NEW.issued_at
  OR OLD.status IN ('voided', 'vault_funded', 'refunded')
  OR (OLD.status = 'issued' AND NEW.status NOT IN ('voided', 'paid_awaiting_funding'))
  OR (OLD.status = 'paid_awaiting_funding' AND (
    NEW.status NOT IN ('vault_funded', 'refund_requested')
    OR OLD.paid_at <> NEW.paid_at
    OR OLD.funding_deadline_at <> NEW.funding_deadline_at
    OR OLD.payment_ref_sha256 <> NEW.payment_ref_sha256
  ))
  OR (OLD.status = 'refund_requested' AND (
    NEW.status <> 'refunded'
    OR OLD.paid_at <> NEW.paid_at
    OR OLD.funding_deadline_at <> NEW.funding_deadline_at
    OR OLD.payment_ref_sha256 <> NEW.payment_ref_sha256
  ))
BEGIN SELECT RAISE(ABORT, 'usd invoice transition forbidden'); END;

CREATE TRIGGER usd_invoices_no_delete BEFORE DELETE ON usd_invoices
BEGIN SELECT RAISE(ABORT, 'usd invoices are permanent'); END;

CREATE TABLE usd_invoice_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_id INTEGER NOT NULL REFERENCES usd_invoices(id),
  event_type TEXT NOT NULL CHECK (event_type IN ('issued', 'voided', 'payment_recorded', 'vault_funded', 'refund_requested', 'refund_completed')),
  actor_github_id TEXT NOT NULL CHECK (actor_github_id GLOB '[1-9]*' AND actor_github_id NOT GLOB '*[^0-9]*' AND length(actor_github_id) <= 16),
  occurred_at TEXT NOT NULL CHECK (length(occurred_at) = 24 AND occurred_at LIKE '____-__-__T__:__:__.___Z')
) STRICT;

CREATE INDEX usd_invoice_events_by_invoice ON usd_invoice_events(invoice_id, occurred_at DESC);

CREATE TRIGGER usd_invoice_events_no_update BEFORE UPDATE ON usd_invoice_events
BEGIN SELECT RAISE(ABORT, 'usd invoice events are immutable'); END;

CREATE TRIGGER usd_invoice_events_no_delete BEFORE DELETE ON usd_invoice_events
BEGIN SELECT RAISE(ABORT, 'usd invoice events are permanent'); END;
