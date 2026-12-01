-- spec/contributor/traceServer.md, "A trace doubles accepted work only through its own single opened pull request, finalized by the merge, with a passing structural check"
CREATE TABLE trace_qualifications (
  run_id TEXT PRIMARY KEY REFERENCES trace_runs(id),
  github_user_id TEXT NOT NULL,
  trace_sha256 TEXT NOT NULL CHECK (length(trace_sha256) = 64),
  validator_version TEXT NOT NULL CHECK (length(validator_version) BETWEEN 1 AND 64),
  outcome TEXT NOT NULL CHECK (outcome IN ('qualified', 'unqualified')),
  reason TEXT NOT NULL CHECK (reason IN (
    'session_export', 'not_session_export', 'unknown_cleaner', 'identity_mismatch',
    'repository_mismatch', 'invalid_window', 'missing_commit', 'too_few_events'
  )),
  at TEXT NOT NULL,
  CHECK ((outcome = 'qualified') = (reason = 'session_export'))
) STRICT;
CREATE INDEX trace_qualifications_at ON trace_qualifications(at, run_id);
CREATE INDEX trace_runs_digest_finalized ON trace_runs(trace_sha256, finalized_at, id);

CREATE TRIGGER trace_qualifications_finalized_run BEFORE INSERT ON trace_qualifications
WHEN NOT EXISTS (
  SELECT 1 FROM trace_runs run
  WHERE run.id = NEW.run_id AND run.github_user_id = NEW.github_user_id
    AND run.state = 'finalized' AND run.trace_sha256 = NEW.trace_sha256
)
BEGIN SELECT RAISE(ABORT, 'a trace qualification needs its finalized run and digest'); END;
CREATE TRIGGER trace_qualifications_no_update BEFORE UPDATE ON trace_qualifications
BEGIN SELECT RAISE(ABORT, 'trace qualifications are append-only'); END;
CREATE TRIGGER trace_qualifications_no_delete BEFORE DELETE ON trace_qualifications
BEGIN SELECT RAISE(ABORT, 'trace qualifications are append-only'); END;
