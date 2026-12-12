-- spec/slopbot/humanChecks.md, "A request binds the requester's wallet and opens only when that wallet's exact deposit is finalized"; spec/slopbot/humanChecks.md, "The fee follows only finalized contract events: revoke and expiry refund it whole, release and collection pay the split"; spec/slopbot/humanChecks.md, "The dispute resolver signs only a recorded decision, and the fee follows the finalized resolution"
CREATE TABLE human_checks (
  check_id TEXT PRIMARY KEY CHECK (length(check_id) = 66 AND check_id GLOB '0x*' AND substr(check_id, 3) NOT GLOB '*[^0-9a-f]*'),
  deposit_id TEXT NOT NULL UNIQUE CHECK (length(deposit_id) = 66 AND deposit_id GLOB '0x*' AND substr(deposit_id, 3) NOT GLOB '*[^0-9a-f]*'),
  requester_github_id TEXT NOT NULL CHECK (
    length(requester_github_id) BETWEEN 1 AND 20 AND
    requester_github_id GLOB '[1-9]*' AND
    requester_github_id NOT GLOB '*[^0-9]*'
  ),
  requester_wallet TEXT NOT NULL CHECK (length(requester_wallet) = 42 AND requester_wallet GLOB '0x*' AND substr(requester_wallet, 3) NOT GLOB '*[^0-9a-f]*'),
  network TEXT NOT NULL CHECK (length(network) BETWEEN 1 AND 40),
  chain_id INTEGER NOT NULL CHECK (chain_id > 0),
  contract TEXT NOT NULL CHECK (length(contract) = 42 AND contract GLOB '0x*' AND substr(contract, 3) NOT GLOB '*[^0-9a-f]*'),
  token TEXT NOT NULL CHECK (length(token) = 42 AND token GLOB '0x*' AND substr(token, 3) NOT GLOB '*[^0-9a-f]*'),
  fee_wallet TEXT NOT NULL CHECK (length(fee_wallet) = 42 AND fee_wallet GLOB '0x*' AND substr(fee_wallet, 3) NOT GLOB '*[^0-9a-f]*'),
  kind TEXT NOT NULL CHECK (kind IN ('ChangeReview', 'ManualQa', 'DeviceTest', 'AccessibilityCheck', 'UsabilityWalkthrough')),
  fee_minor INTEGER NOT NULL CHECK (fee_minor BETWEEN 1000000 AND 500000000),
  share_bps INTEGER NOT NULL CHECK (share_bps BETWEEN 8000 AND 8500),
  repository_id INTEGER NOT NULL CHECK (repository_id > 0),
  opened_at TEXT NOT NULL,
  phase TEXT NOT NULL CHECK (phase IN ('Requested', 'Open', 'Claimed', 'Assigned', 'Delivered', 'Disputed', 'Released', 'Refunded', 'Cancelled')),
  checker_github_id TEXT CHECK (checker_github_id IS NULL OR (
    length(checker_github_id) BETWEEN 1 AND 20 AND
    checker_github_id GLOB '[1-9]*' AND
    checker_github_id NOT GLOB '*[^0-9]*'
  )),
  state_json TEXT NOT NULL CHECK (json_valid(state_json) AND json_type(state_json) = 'object'),
  version INTEGER NOT NULL CHECK (version >= 1),
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX human_checks_requester ON human_checks(requester_github_id, opened_at);
CREATE INDEX human_checks_checker ON human_checks(checker_github_id, updated_at);
CREATE INDEX human_checks_phase ON human_checks(phase, updated_at);

CREATE TRIGGER human_checks_fixed
BEFORE UPDATE ON human_checks
  WHEN NEW.check_id IS NOT OLD.check_id OR NEW.deposit_id IS NOT OLD.deposit_id
    OR NEW.requester_github_id IS NOT OLD.requester_github_id OR NEW.requester_wallet IS NOT OLD.requester_wallet
    OR NEW.network IS NOT OLD.network OR NEW.chain_id IS NOT OLD.chain_id OR NEW.contract IS NOT OLD.contract
    OR NEW.token IS NOT OLD.token OR NEW.fee_wallet IS NOT OLD.fee_wallet OR NEW.kind IS NOT OLD.kind
    OR NEW.fee_minor IS NOT OLD.fee_minor OR NEW.share_bps IS NOT OLD.share_bps
    OR NEW.repository_id IS NOT OLD.repository_id OR NEW.opened_at IS NOT OLD.opened_at
    OR NEW.version != OLD.version + 1
BEGIN SELECT RAISE(ABORT, 'a human check keeps its request and advances one version at a time'); END;

CREATE TRIGGER human_checks_final
BEFORE UPDATE ON human_checks
  WHEN OLD.phase IN ('Released', 'Refunded', 'Cancelled') AND NEW.phase IS NOT OLD.phase
BEGIN SELECT RAISE(ABORT, 'released, refunded and cancelled checks are final'); END;

CREATE TRIGGER human_checks_no_delete
BEFORE DELETE ON human_checks
BEGIN SELECT RAISE(ABORT, 'human checks are never deleted'); END;

CREATE TABLE human_check_transitions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  check_id TEXT NOT NULL REFERENCES human_checks(check_id),
  version INTEGER NOT NULL CHECK (version >= 1),
  event TEXT NOT NULL CHECK (length(event) BETWEEN 1 AND 40),
  actor_github_id TEXT CHECK (actor_github_id IS NULL OR (
    length(actor_github_id) BETWEEN 1 AND 20 AND
    actor_github_id GLOB '[1-9]*' AND
    actor_github_id NOT GLOB '*[^0-9]*'
  )),
  chain_event_id INTEGER,
  at TEXT NOT NULL,
  UNIQUE (check_id, version)
) STRICT;

CREATE TRIGGER human_check_transitions_no_update
BEFORE UPDATE ON human_check_transitions
BEGIN SELECT RAISE(ABORT, 'human check history is append-only'); END;

CREATE TRIGGER human_check_transitions_no_delete
BEFORE DELETE ON human_check_transitions
BEGIN SELECT RAISE(ABORT, 'human check history is append-only'); END;

CREATE TABLE human_check_deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  check_id TEXT NOT NULL REFERENCES human_checks(check_id),
  checker_github_id TEXT NOT NULL CHECK (
    length(checker_github_id) BETWEEN 1 AND 20 AND
    checker_github_id GLOB '[1-9]*' AND
    checker_github_id NOT GLOB '*[^0-9]*'
  ),
  verdict TEXT NOT NULL CHECK (verdict IN ('ReadyToSubmit', 'NeedsChanges', 'DoNotSubmit')),
  notes TEXT NOT NULL CHECK (length(notes) BETWEEN 1 AND 20000),
  notes_digest TEXT NOT NULL CHECK (length(notes_digest) = 64 AND notes_digest NOT GLOB '*[^0-9a-f]*'),
  evidence_digest TEXT NOT NULL CHECK (evidence_digest = '' OR (length(evidence_digest) = 64 AND evidence_digest NOT GLOB '*[^0-9a-f]*')),
  evidence_bytes INTEGER NOT NULL CHECK (evidence_bytes BETWEEN 0 AND 2147483648),
  report_digest TEXT NOT NULL CHECK (length(report_digest) = 66 AND report_digest GLOB '0x*' AND substr(report_digest, 3) NOT GLOB '*[^0-9a-f]*'),
  delivered_at TEXT NOT NULL,
  CHECK ((evidence_digest = '') = (evidence_bytes = 0)),
  UNIQUE (check_id, report_digest)
) STRICT;

CREATE TRIGGER human_check_deliveries_no_update
BEFORE UPDATE ON human_check_deliveries
BEGIN SELECT RAISE(ABORT, 'human check deliveries are append-only'); END;

CREATE TRIGGER human_check_deliveries_no_delete
BEFORE DELETE ON human_check_deliveries
BEGIN SELECT RAISE(ABORT, 'human check deliveries are append-only'); END;

CREATE TABLE human_check_dispute_reasons (
  check_id TEXT NOT NULL REFERENCES human_checks(check_id),
  requester_github_id TEXT NOT NULL CHECK (
    length(requester_github_id) BETWEEN 1 AND 20 AND
    requester_github_id GLOB '[1-9]*' AND
    requester_github_id NOT GLOB '*[^0-9]*'
  ),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 4000),
  reason_digest TEXT NOT NULL CHECK (length(reason_digest) = 66 AND reason_digest GLOB '0x*' AND substr(reason_digest, 3) NOT GLOB '*[^0-9a-f]*'),
  at TEXT NOT NULL,
  PRIMARY KEY (check_id, reason_digest)
) STRICT;

CREATE TRIGGER human_check_dispute_reasons_no_update
BEFORE UPDATE ON human_check_dispute_reasons
BEGIN SELECT RAISE(ABORT, 'human check dispute reasons are append-only'); END;

CREATE TRIGGER human_check_dispute_reasons_no_delete
BEFORE DELETE ON human_check_dispute_reasons
BEGIN SELECT RAISE(ABORT, 'human check dispute reasons are append-only'); END;

CREATE TABLE human_check_chain_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  network TEXT NOT NULL CHECK (length(network) BETWEEN 1 AND 40),
  contract TEXT NOT NULL CHECK (length(contract) = 42 AND contract GLOB '0x*' AND substr(contract, 3) NOT GLOB '*[^0-9a-f]*'),
  deposit_id TEXT NOT NULL,
  event TEXT NOT NULL CHECK (event IN ('Deposited', 'CheckerAssigned', 'Reopened', 'Revoked', 'Expired', 'Delivered', 'Released', 'Disputed', 'Collected', 'Resolved',
    'Credited', 'FeeOwed', 'CreditWithdrawn', 'FeesSwept')),
  fields_json TEXT NOT NULL CHECK (json_valid(fields_json) AND json_type(fields_json) = 'object'),
  tx_hash TEXT NOT NULL CHECK (length(tx_hash) = 66 AND tx_hash GLOB '0x*' AND substr(tx_hash, 3) NOT GLOB '*[^0-9a-f]*'),
  block_number INTEGER NOT NULL CHECK (block_number >= 0),
  block_hash TEXT NOT NULL CHECK (length(block_hash) = 66 AND block_hash GLOB '0x*' AND substr(block_hash, 3) NOT GLOB '*[^0-9a-f]*'),
  log_index INTEGER NOT NULL CHECK (log_index >= 0),
  block_time TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  outcome TEXT CHECK (outcome IS NULL OR outcome IN ('applied', 'not_ours', 'refused')),
  check_id TEXT REFERENCES human_checks(check_id),
  outcome_at TEXT,
  CHECK ((outcome IS NULL) = (outcome_at IS NULL)),
  CHECK (CASE WHEN event IN ('CreditWithdrawn', 'FeesSwept') THEN deposit_id = ''
    ELSE length(deposit_id) = 66 AND deposit_id GLOB '0x*' AND substr(deposit_id, 3) NOT GLOB '*[^0-9a-f]*' END),
  UNIQUE (network, contract, tx_hash, log_index)
) STRICT;

CREATE INDEX human_check_chain_events_pending ON human_check_chain_events(network, contract, outcome, block_number, log_index);

CREATE TRIGGER human_check_chain_events_once
BEFORE UPDATE ON human_check_chain_events
  WHEN OLD.outcome IS NOT NULL OR NEW.outcome IS NULL
    OR NEW.id IS NOT OLD.id OR NEW.network IS NOT OLD.network OR NEW.contract IS NOT OLD.contract
    OR NEW.deposit_id IS NOT OLD.deposit_id OR NEW.event IS NOT OLD.event OR NEW.fields_json IS NOT OLD.fields_json
    OR NEW.tx_hash IS NOT OLD.tx_hash OR NEW.block_number IS NOT OLD.block_number OR NEW.block_hash IS NOT OLD.block_hash
    OR NEW.log_index IS NOT OLD.log_index OR NEW.block_time IS NOT OLD.block_time OR NEW.recorded_at IS NOT OLD.recorded_at
BEGIN SELECT RAISE(ABORT, 'a finalized human check event is recorded once and settled once'); END;

CREATE TRIGGER human_check_chain_events_no_delete
BEFORE DELETE ON human_check_chain_events
BEGIN SELECT RAISE(ABORT, 'finalized human check events are never deleted'); END;

CREATE TABLE human_check_cursors (
  network TEXT NOT NULL CHECK (length(network) BETWEEN 1 AND 40),
  contract TEXT NOT NULL CHECK (length(contract) = 42 AND contract GLOB '0x*' AND substr(contract, 3) NOT GLOB '*[^0-9a-f]*'),
  next_block INTEGER NOT NULL CHECK (next_block >= 0),
  PRIMARY KEY (network, contract)
) STRICT;

CREATE TABLE human_check_readings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  check_id TEXT NOT NULL REFERENCES human_checks(check_id),
  available INTEGER NOT NULL CHECK (available IN (0, 1)),
  obvious TEXT NOT NULL CHECK (obvious IN ('NotObvious', 'NoDelivery', 'FakeDelivery', 'FinishedWorkDisputed')),
  uphold INTEGER NOT NULL CHECK (uphold IN (0, 1)),
  model TEXT NOT NULL CHECK (length(model) <= 200),
  provider TEXT NOT NULL CHECK (length(provider) <= 40),
  evidence_digest TEXT NOT NULL CHECK (evidence_digest = '' OR (length(evidence_digest) = 64 AND evidence_digest NOT GLOB '*[^0-9a-f]*')),
  confidence_hundredths INTEGER NOT NULL CHECK (confidence_hundredths BETWEEN 0 AND 100),
  calls INTEGER NOT NULL CHECK (calls >= 0),
  request_ids_json TEXT NOT NULL CHECK (json_valid(request_ids_json) AND json_type(request_ids_json) = 'array'),
  at TEXT NOT NULL
) STRICT;

CREATE TRIGGER human_check_readings_no_update
BEFORE UPDATE ON human_check_readings
BEGIN SELECT RAISE(ABORT, 'human check dispute readings are append-only'); END;

CREATE TRIGGER human_check_readings_no_delete
BEFORE DELETE ON human_check_readings
BEGIN SELECT RAISE(ABORT, 'human check dispute readings are append-only'); END;

CREATE TABLE human_check_decisions (
  check_id TEXT PRIMARY KEY REFERENCES human_checks(check_id),
  deposit_id TEXT NOT NULL CHECK (length(deposit_id) = 66 AND deposit_id GLOB '0x*' AND substr(deposit_id, 3) NOT GLOB '*[^0-9a-f]*'),
  network TEXT NOT NULL CHECK (length(network) BETWEEN 1 AND 40),
  chain_id INTEGER NOT NULL CHECK (chain_id > 0),
  contract TEXT NOT NULL CHECK (length(contract) = 42 AND contract GLOB '0x*' AND substr(contract, 3) NOT GLOB '*[^0-9a-f]*'),
  uphold INTEGER NOT NULL CHECK (uphold IN (0, 1)),
  by_bot INTEGER NOT NULL CHECK (by_bot IN (0, 1)),
  by_rule INTEGER NOT NULL CHECK (by_rule IN (0, 1)),
  model TEXT NOT NULL CHECK (length(model) <= 200),
  provider TEXT NOT NULL CHECK (length(provider) <= 40),
  evidence_digest TEXT NOT NULL CHECK (evidence_digest = '' OR (length(evidence_digest) = 64 AND evidence_digest NOT GLOB '*[^0-9a-f]*')
    OR (length(evidence_digest) = 66 AND evidence_digest GLOB '0x*' AND substr(evidence_digest, 3) NOT GLOB '*[^0-9a-f]*')),
  confidence_hundredths INTEGER NOT NULL CHECK (confidence_hundredths BETWEEN 0 AND 100),
  moderator_github_id TEXT CHECK (moderator_github_id IS NULL OR (
    length(moderator_github_id) BETWEEN 1 AND 20 AND
    moderator_github_id GLOB '[1-9]*' AND
    moderator_github_id NOT GLOB '*[^0-9]*'
  )),
  decided_at TEXT NOT NULL,
  CHECK (CASE WHEN by_rule = 1
    THEN by_bot = 1 AND uphold = 1 AND model = '' AND provider = '' AND length(evidence_digest) = 66 AND moderator_github_id IS NULL
    WHEN by_bot = 1
    THEN model != '' AND provider != '' AND length(evidence_digest) = 64 AND confidence_hundredths >= 90 AND moderator_github_id IS NULL
    ELSE moderator_github_id IS NOT NULL AND model = '' AND provider = '' AND evidence_digest = '' AND confidence_hundredths = 0 END)
) STRICT;

CREATE TRIGGER human_check_decisions_no_update
BEFORE UPDATE ON human_check_decisions
BEGIN SELECT RAISE(ABORT, 'a human check dispute is decided once'); END;

CREATE TRIGGER human_check_decisions_no_delete
BEFORE DELETE ON human_check_decisions
BEGIN SELECT RAISE(ABORT, 'a human check dispute is decided once'); END;

CREATE TABLE human_check_resolver_sends (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  check_id TEXT NOT NULL REFERENCES human_check_decisions(check_id),
  deposit_id TEXT NOT NULL CHECK (length(deposit_id) = 66 AND deposit_id GLOB '0x*' AND substr(deposit_id, 3) NOT GLOB '*[^0-9a-f]*'),
  network TEXT NOT NULL CHECK (length(network) BETWEEN 1 AND 40),
  chain_id INTEGER NOT NULL CHECK (chain_id > 0),
  contract TEXT NOT NULL CHECK (length(contract) = 42 AND contract GLOB '0x*' AND substr(contract, 3) NOT GLOB '*[^0-9a-f]*'),
  refund INTEGER NOT NULL CHECK (refund IN (0, 1)),
  resolver TEXT NOT NULL CHECK (length(resolver) = 42 AND resolver GLOB '0x*' AND substr(resolver, 3) NOT GLOB '*[^0-9a-f]*'),
  evm_nonce INTEGER NOT NULL CHECK (evm_nonce >= 0),
  tx_id TEXT NOT NULL CHECK (length(tx_id) = 66 AND tx_id GLOB '0x*' AND substr(tx_id, 3) NOT GLOB '*[^0-9a-f]*'),
  raw_tx TEXT NOT NULL CHECK (length(raw_tx) BETWEEN 4 AND 4096 AND raw_tx GLOB '0x*'),
  maximum_native_wei TEXT NOT NULL CHECK (length(maximum_native_wei) BETWEEN 1 AND 20 AND maximum_native_wei NOT GLOB '*[^0-9]*'),
  signed_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('signed', 'finalized', 'failed')),
  status_at TEXT NOT NULL,
  UNIQUE (network, tx_id)
) STRICT;

CREATE UNIQUE INDEX human_check_resolver_sends_once ON human_check_resolver_sends(check_id);

CREATE TRIGGER human_check_resolver_sends_decided
BEFORE INSERT ON human_check_resolver_sends
  WHEN NOT EXISTS (
    SELECT 1 FROM human_check_decisions d
    WHERE d.check_id = NEW.check_id AND d.deposit_id = NEW.deposit_id AND d.network = NEW.network
      AND d.chain_id = NEW.chain_id AND d.contract = NEW.contract AND d.uphold = NEW.refund
  )
BEGIN SELECT RAISE(ABORT, 'the dispute resolver signs only the recorded decision'); END;

CREATE TRIGGER human_check_resolver_sends_fixed
BEFORE UPDATE ON human_check_resolver_sends
  WHEN NEW.id IS NOT OLD.id OR NEW.check_id IS NOT OLD.check_id OR NEW.deposit_id IS NOT OLD.deposit_id OR NEW.network IS NOT OLD.network
    OR NEW.chain_id IS NOT OLD.chain_id OR NEW.contract IS NOT OLD.contract OR NEW.refund IS NOT OLD.refund
    OR NEW.resolver IS NOT OLD.resolver OR NEW.evm_nonce IS NOT OLD.evm_nonce OR NEW.tx_id IS NOT OLD.tx_id
    OR NEW.raw_tx IS NOT OLD.raw_tx OR NEW.maximum_native_wei IS NOT OLD.maximum_native_wei OR NEW.signed_at IS NOT OLD.signed_at
    OR OLD.status != 'signed'
BEGIN SELECT RAISE(ABORT, 'a recorded resolver send keeps its bytes and settles once'); END;

CREATE TRIGGER human_check_resolver_sends_no_delete
BEFORE DELETE ON human_check_resolver_sends
BEGIN SELECT RAISE(ABORT, 'recorded resolver sends are never deleted'); END;

CREATE TABLE human_check_resolver_refusals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  check_id TEXT NOT NULL REFERENCES human_check_decisions(check_id),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 200),
  at TEXT NOT NULL
) STRICT;

CREATE INDEX human_check_resolver_refusals_check ON human_check_resolver_refusals(check_id, at);

CREATE TRIGGER human_check_resolver_refusals_no_update
BEFORE UPDATE ON human_check_resolver_refusals
BEGIN SELECT RAISE(ABORT, 'resolver refusals are append-only'); END;

CREATE TRIGGER human_check_resolver_refusals_no_delete
BEFORE DELETE ON human_check_resolver_refusals
BEGIN SELECT RAISE(ABORT, 'resolver refusals are append-only'); END;

CREATE TABLE human_check_steps (
  check_id TEXT PRIMARY KEY REFERENCES human_checks(check_id),
  steps TEXT NOT NULL CHECK (length(steps) BETWEEN 1 AND 8000),
  steps_digest TEXT NOT NULL CHECK (length(steps_digest) = 64 AND steps_digest NOT GLOB '*[^0-9a-f]*'),
  at TEXT NOT NULL
) STRICT;

CREATE TRIGGER human_check_steps_no_update
BEFORE UPDATE ON human_check_steps
BEGIN SELECT RAISE(ABORT, 'a human check keeps its written steps'); END;

CREATE TRIGGER human_check_steps_no_delete
BEFORE DELETE ON human_check_steps
BEGIN SELECT RAISE(ABORT, 'a human check keeps its written steps'); END;
