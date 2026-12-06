-- spec/settlement/payoutIdentityHold.md, "Thresholds start disabled, payer entities start unassigned, and only operators change them or record verifications"; spec/settlement/payoutIdentityHold.md, "A payout above an active threshold waits in Held until cleared, and terminal decisions never change"
CREATE TABLE payout_identity_thresholds (
  programme_kind TEXT PRIMARY KEY CHECK (programme_kind IN ('ordinary-monthly', 'prize-programme', 'security-bounty', 'sponsor-programme')),
  threshold_micro INTEGER CHECK (threshold_micro IS NULL OR threshold_micro > 0),
  payer_entity TEXT CHECK (payer_entity IS NULL OR payer_entity IN ('slop-entity', 'partner-entity', 'project-sponsor')),
  updated_by_github_id TEXT NOT NULL CHECK (updated_by_github_id GLOB '[1-9]*' AND updated_by_github_id NOT GLOB '*[^0-9]*' AND length(updated_by_github_id) <= 16),
  updated_at TEXT NOT NULL CHECK (length(updated_at) = 24 AND updated_at LIKE '____-__-__T__:__:__.___Z')
) STRICT;

CREATE TRIGGER payout_identity_thresholds_no_delete BEFORE DELETE ON payout_identity_thresholds
BEGIN SELECT RAISE(ABORT, 'payout identity threshold config permanent'); END;

CREATE TABLE payout_identity_config_decisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  programme_kind TEXT NOT NULL CHECK (programme_kind IN ('ordinary-monthly', 'prize-programme', 'security-bounty', 'sponsor-programme')),
  decision_kind TEXT NOT NULL CHECK (decision_kind IN ('threshold', 'payer-entity')),
  threshold_micro INTEGER CHECK (threshold_micro IS NULL OR threshold_micro > 0),
  payer_entity TEXT CHECK (payer_entity IS NULL OR payer_entity IN ('slop-entity', 'partner-entity', 'project-sponsor')),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 1000),
  actor_github_id TEXT NOT NULL CHECK (actor_github_id GLOB '[1-9]*' AND actor_github_id NOT GLOB '*[^0-9]*' AND length(actor_github_id) <= 16),
  decided_at TEXT NOT NULL CHECK (length(decided_at) = 24 AND decided_at LIKE '____-__-__T__:__:__.___Z')
) STRICT;

CREATE INDEX payout_identity_config_decisions_by_programme ON payout_identity_config_decisions(programme_kind, decided_at DESC);

CREATE TRIGGER payout_identity_config_decisions_no_update BEFORE UPDATE ON payout_identity_config_decisions
BEGIN SELECT RAISE(ABORT, 'payout identity config decisions are immutable'); END;

CREATE TRIGGER payout_identity_config_decisions_no_delete BEFORE DELETE ON payout_identity_config_decisions
BEGIN SELECT RAISE(ABORT, 'payout identity config decisions are permanent'); END;

CREATE TABLE payout_identity_verifications (
  github_user_id TEXT PRIMARY KEY CHECK (github_user_id GLOB '[1-9]*' AND github_user_id NOT GLOB '*[^0-9]*' AND length(github_user_id) <= 16),
  status TEXT NOT NULL CHECK (status IN ('verified', 'revoked')),
  tax_form_kind TEXT NOT NULL CHECK (tax_form_kind IN ('W9', 'W8BEN', 'W8BENE')),
  evidence_ref_sha256 TEXT NOT NULL CHECK (length(evidence_ref_sha256) = 64 AND evidence_ref_sha256 NOT GLOB '*[^0-9a-f]*'),
  verified_by_github_id TEXT NOT NULL CHECK (verified_by_github_id GLOB '[1-9]*' AND verified_by_github_id NOT GLOB '*[^0-9]*' AND length(verified_by_github_id) <= 16),
  verified_at TEXT NOT NULL CHECK (length(verified_at) = 24 AND verified_at LIKE '____-__-__T__:__:__.___Z'),
  revoked_by_github_id TEXT CHECK (revoked_by_github_id IS NULL OR (revoked_by_github_id GLOB '[1-9]*' AND revoked_by_github_id NOT GLOB '*[^0-9]*' AND length(revoked_by_github_id) <= 16)),
  revoked_at TEXT CHECK (revoked_at IS NULL OR (length(revoked_at) = 24 AND revoked_at LIKE '____-__-__T__:__:__.___Z')),
  CHECK (
    (status = 'verified' AND revoked_at IS NULL AND revoked_by_github_id IS NULL)
    OR (status = 'revoked' AND revoked_at IS NOT NULL AND revoked_by_github_id IS NOT NULL)
  )
) STRICT;

CREATE TRIGGER payout_identity_verifications_no_delete BEFORE DELETE ON payout_identity_verifications
BEGIN SELECT RAISE(ABORT, 'payout identity verification records are permanent'); END;

CREATE TABLE payout_identity_verification_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  github_user_id TEXT NOT NULL REFERENCES payout_identity_verifications(github_user_id),
  event_type TEXT NOT NULL CHECK (event_type IN ('verified', 'revoked')),
  tax_form_kind TEXT NOT NULL CHECK (tax_form_kind IN ('W9', 'W8BEN', 'W8BENE')),
  evidence_ref_sha256 TEXT NOT NULL CHECK (length(evidence_ref_sha256) = 64 AND evidence_ref_sha256 NOT GLOB '*[^0-9a-f]*'),
  actor_github_id TEXT NOT NULL CHECK (actor_github_id GLOB '[1-9]*' AND actor_github_id NOT GLOB '*[^0-9]*' AND length(actor_github_id) <= 16),
  occurred_at TEXT NOT NULL CHECK (length(occurred_at) = 24 AND occurred_at LIKE '____-__-__T__:__:__.___Z')
) STRICT;

CREATE INDEX payout_identity_verification_events_by_user ON payout_identity_verification_events(github_user_id, occurred_at DESC);

CREATE TRIGGER payout_identity_verification_events_no_update BEFORE UPDATE ON payout_identity_verification_events
BEGIN SELECT RAISE(ABORT, 'payout identity verification events are immutable'); END;

CREATE TRIGGER payout_identity_verification_events_no_delete BEFORE DELETE ON payout_identity_verification_events
BEGIN SELECT RAISE(ABORT, 'payout identity verification events are permanent'); END;

CREATE TABLE payout_identity_holds (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  obligation_id INTEGER NOT NULL UNIQUE CHECK (obligation_id > 0),
  github_user_id TEXT NOT NULL CHECK (github_user_id GLOB '[1-9]*' AND github_user_id NOT GLOB '*[^0-9]*' AND length(github_user_id) <= 16),
  programme_kind TEXT NOT NULL CHECK (programme_kind IN ('ordinary-monthly', 'prize-programme', 'security-bounty', 'sponsor-programme')),
  amount_micro INTEGER NOT NULL CHECK (amount_micro > 0),
  status TEXT NOT NULL CHECK (status IN ('cleared', 'held', 'released', 'cancelled')),
  evaluated_at TEXT NOT NULL CHECK (length(evaluated_at) = 24 AND evaluated_at LIKE '____-__-__T__:__:__.___Z'),
  resolved_at TEXT CHECK (resolved_at IS NULL OR (length(resolved_at) = 24 AND resolved_at LIKE '____-__-__T__:__:__.___Z')),
  resolved_by_github_id TEXT CHECK (resolved_by_github_id IS NULL OR (resolved_by_github_id GLOB '[1-9]*' AND resolved_by_github_id NOT GLOB '*[^0-9]*' AND length(resolved_by_github_id) <= 16)),
  CHECK (
    (status = 'held' AND resolved_at IS NULL)
    OR (status IN ('cleared', 'released', 'cancelled') AND resolved_at IS NOT NULL)
  )
) STRICT;

CREATE INDEX payout_identity_holds_by_user ON payout_identity_holds(github_user_id, status);
CREATE INDEX payout_identity_holds_by_status ON payout_identity_holds(status, evaluated_at);

CREATE TRIGGER payout_identity_holds_resolve_only BEFORE UPDATE ON payout_identity_holds
WHEN OLD.seq <> NEW.seq
  OR OLD.obligation_id <> NEW.obligation_id
  OR OLD.github_user_id <> NEW.github_user_id
  OR OLD.programme_kind <> NEW.programme_kind
  OR OLD.amount_micro <> NEW.amount_micro
  OR OLD.evaluated_at <> NEW.evaluated_at
  OR OLD.status <> 'held'
  OR NEW.status NOT IN ('released', 'cancelled')
  OR NEW.resolved_at IS NULL
BEGIN SELECT RAISE(ABORT, 'payout identity hold may only resolve once from held'); END;

CREATE TRIGGER payout_identity_holds_no_delete BEFORE DELETE ON payout_identity_holds
BEGIN SELECT RAISE(ABORT, 'payout identity holds are permanent'); END;
