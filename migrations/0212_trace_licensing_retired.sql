-- spec/contributor/traceLicensing.md, "Retirement withdraws every active licence and setting once with a program_retired record"; spec/contributor/traceLicensing.md, "After retirement nothing grants a licence or turns the setting on"
PRAGMA foreign_keys = OFF;
PRAGMA defer_foreign_keys = ON;

CREATE INDEX trace_upload_intents_0212_run ON trace_upload_intents(run_id);
CREATE INDEX trace_uploads_0212_run ON trace_uploads(run_id);
CREATE INDEX trace_attachment_commits_0212_run ON trace_attachment_commits(run_id);

CREATE TABLE trace_runs_0212_copy (
  id TEXT, client_run_id TEXT, github_user_id TEXT, github_login TEXT,
  project_id TEXT, repository TEXT, project_policy_revision TEXT,
  provider TEXT, model TEXT, client TEXT, client_version TEXT, state TEXT,
  trace_sha256 TEXT, created_at TEXT, finalized_at TEXT,
  create_idempotency_key TEXT, terms_version TEXT
) STRICT;
INSERT INTO trace_runs_0212_copy (
  id, client_run_id, github_user_id, github_login, project_id, repository,
  project_policy_revision, provider, model, client, client_version, state,
  trace_sha256, created_at, finalized_at, create_idempotency_key, terms_version
)
SELECT
  id, client_run_id, github_user_id, github_login, project_id, repository,
  project_policy_revision, provider, model, client, client_version, state,
  trace_sha256, created_at, finalized_at, create_idempotency_key, terms_version
FROM trace_runs;

CREATE TABLE trace_licensing_events_0212_copy (
  id INTEGER, github_id TEXT, kind TEXT, terms_version TEXT,
  affected_count INTEGER, at TEXT
) STRICT;
INSERT INTO trace_licensing_events_0212_copy (id, github_id, kind, terms_version, affected_count, at)
SELECT id, github_id, kind, terms_version, affected_count, at FROM trace_licensing_events;

CREATE TABLE trace_licence_events_0212_copy (
  id INTEGER, run_id TEXT, github_id TEXT, kind TEXT, reason TEXT,
  account_event_id INTEGER, at TEXT
) STRICT;
INSERT INTO trace_licence_events_0212_copy (id, run_id, github_id, kind, reason, account_event_id, at)
SELECT id, run_id, github_id, kind, reason, account_event_id, at FROM trace_licence_events;

DROP TRIGGER trace_licence_events_no_update;
DROP TRIGGER trace_licence_events_no_delete;
DROP INDEX trace_licence_events_run;
DROP TABLE trace_licence_events;

DROP TRIGGER trace_licensing_events_no_update;
DROP TRIGGER trace_licensing_events_no_delete;
DROP INDEX trace_licensing_events_account;
DROP TABLE trace_licensing_events;

DROP INDEX trace_runs_account_finalized;
DROP TABLE trace_runs;

CREATE TABLE trace_runs (
  id TEXT PRIMARY KEY,
  client_run_id TEXT NOT NULL,
  github_user_id TEXT NOT NULL,
  github_login TEXT NOT NULL,
  project_id TEXT NOT NULL,
  repository TEXT NOT NULL,
  project_policy_revision TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  client TEXT NOT NULL,
  client_version TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('awaiting_trace', 'trace_uploaded', 'finalized')),
  trace_sha256 TEXT,
  created_at TEXT NOT NULL,
  finalized_at TEXT,
  create_idempotency_key TEXT NOT NULL,
  terms_version TEXT CHECK (terms_version IS NULL OR terms_version IN (
    'private-trace-v1', 'private-trace-v2', 'private-trace-v3', 'private-trace-v4'
  )),
  UNIQUE (github_user_id, create_idempotency_key),
  CHECK (trace_sha256 IS NULL OR length(trace_sha256) = 64),
  CHECK (state != 'finalized' OR (trace_sha256 IS NOT NULL AND finalized_at IS NOT NULL))
) STRICT;
INSERT INTO trace_runs (
  id, client_run_id, github_user_id, github_login, project_id, repository,
  project_policy_revision, provider, model, client, client_version, state,
  trace_sha256, created_at, finalized_at, create_idempotency_key, terms_version
)
SELECT
  id, client_run_id, github_user_id, github_login, project_id, repository,
  project_policy_revision, provider, model, client, client_version, state,
  trace_sha256, created_at, finalized_at, create_idempotency_key, terms_version
FROM trace_runs_0212_copy;
DROP TABLE trace_runs_0212_copy;
CREATE INDEX trace_runs_account_finalized ON trace_runs(github_user_id, finalized_at);

CREATE TABLE trace_licensing_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  github_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('enabled', 'disabled', 'opted_in', 'account_closed', 'program_retired')),
  terms_version TEXT NOT NULL CHECK (terms_version IN (
    'private-trace-v1', 'private-trace-v2', 'private-trace-v3', 'private-trace-v4'
  )),
  affected_count INTEGER NOT NULL DEFAULT 0 CHECK (affected_count >= 0),
  at TEXT NOT NULL
) STRICT;
INSERT INTO trace_licensing_events (id, github_id, kind, terms_version, affected_count, at)
SELECT id, github_id, kind, terms_version, affected_count, at FROM trace_licensing_events_0212_copy ORDER BY id;
DROP TABLE trace_licensing_events_0212_copy;
CREATE INDEX trace_licensing_events_account ON trace_licensing_events(github_id, id);

CREATE TABLE trace_licence_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL REFERENCES trace_runs(id),
  github_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('granted', 'withdrawn')),
  reason TEXT NOT NULL CHECK (reason IN ('upload', 'opt_in', 'setting_off', 'account_closed', 'program_retired')),
  account_event_id INTEGER REFERENCES trace_licensing_events(id),
  at TEXT NOT NULL
) STRICT;
INSERT INTO trace_licence_events (id, run_id, github_id, kind, reason, account_event_id, at)
SELECT id, run_id, github_id, kind, reason, account_event_id, at FROM trace_licence_events_0212_copy ORDER BY id;
DROP TABLE trace_licence_events_0212_copy;
CREATE INDEX trace_licence_events_run ON trace_licence_events(run_id, id);

CREATE TABLE trace_licensing_0212_retired (at TEXT NOT NULL) STRICT;
INSERT INTO trace_licensing_0212_retired (at) VALUES (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));

INSERT INTO trace_licensing_events (github_id, kind, terms_version, affected_count, at)
SELECT account.github_id, 'program_retired', 'private-trace-v4',
  (SELECT count(*) FROM trace_licences licence WHERE licence.github_id = account.github_id AND licence.state = 'licensed'),
  (SELECT at FROM trace_licensing_0212_retired)
FROM (
  SELECT github_id FROM trace_licensing_settings WHERE enabled = 1
  UNION
  SELECT github_id FROM trace_licences WHERE state = 'licensed'
) account
ORDER BY account.github_id;

INSERT INTO trace_licence_events (run_id, github_id, kind, reason, account_event_id, at)
SELECT licence.run_id, licence.github_id, 'withdrawn', 'program_retired',
  (SELECT MAX(event.id) FROM trace_licensing_events event WHERE event.github_id = licence.github_id AND event.kind = 'program_retired'),
  (SELECT at FROM trace_licensing_0212_retired)
FROM trace_licences licence
WHERE licence.state = 'licensed'
ORDER BY licence.github_id, licence.run_id;

UPDATE trace_licences SET state = 'withdrawn', updated_at = (SELECT at FROM trace_licensing_0212_retired) WHERE state = 'licensed';
UPDATE trace_licensing_settings SET enabled = 0, changed_at = (SELECT at FROM trace_licensing_0212_retired) WHERE enabled = 1;
DROP TABLE trace_licensing_0212_retired;

CREATE TRIGGER trace_licensing_events_no_update BEFORE UPDATE ON trace_licensing_events
BEGIN SELECT RAISE(ABORT, 'trace licensing history is append-only'); END;
CREATE TRIGGER trace_licensing_events_no_delete BEFORE DELETE ON trace_licensing_events
BEGIN SELECT RAISE(ABORT, 'trace licensing history is append-only'); END;
CREATE TRIGGER trace_licence_events_no_update BEFORE UPDATE ON trace_licence_events
BEGIN SELECT RAISE(ABORT, 'trace licence history is append-only'); END;
CREATE TRIGGER trace_licence_events_no_delete BEFORE DELETE ON trace_licence_events
BEGIN SELECT RAISE(ABORT, 'trace licence history is append-only'); END;
CREATE TRIGGER trace_licensing_events_retired BEFORE INSERT ON trace_licensing_events
BEGIN SELECT RAISE(ABORT, 'trace licensing has ended'); END;
CREATE TRIGGER trace_licence_events_retired BEFORE INSERT ON trace_licence_events
BEGIN SELECT RAISE(ABORT, 'trace licensing has ended'); END;
CREATE TRIGGER trace_licences_retired_insert BEFORE INSERT ON trace_licences
BEGIN SELECT RAISE(ABORT, 'trace licensing has ended'); END;
CREATE TRIGGER trace_licences_retired_update BEFORE UPDATE ON trace_licences
BEGIN SELECT RAISE(ABORT, 'trace licensing has ended'); END;
CREATE TRIGGER trace_licensing_settings_retired_insert BEFORE INSERT ON trace_licensing_settings
BEGIN SELECT RAISE(ABORT, 'trace licensing has ended'); END;
CREATE TRIGGER trace_licensing_settings_retired_update BEFORE UPDATE ON trace_licensing_settings
BEGIN SELECT RAISE(ABORT, 'trace licensing has ended'); END;

DROP INDEX trace_upload_intents_0212_run;
DROP INDEX trace_uploads_0212_run;
DROP INDEX trace_attachment_commits_0212_run;

PRAGMA foreign_keys = ON;
