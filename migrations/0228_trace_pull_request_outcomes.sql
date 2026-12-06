-- spec/contributor/traceServer.md, "A pull request's merge or close reaches the runs that opened it from GitHub, never from the agent".
CREATE TABLE trace_pull_request_outcomes (
  run_id TEXT NOT NULL REFERENCES trace_runs(id),
  github_user_id TEXT NOT NULL,
  pull_request_node_id TEXT NOT NULL CHECK (length(pull_request_node_id) BETWEEN 1 AND 128),
  outcome TEXT NOT NULL CHECK (outcome IN ('merged', 'closed', 'reopened')),
  occurred_at TEXT NOT NULL CHECK (length(occurred_at) = 24 AND occurred_at LIKE '____-__-__T__:__:__.___Z'),
  merge_commit_sha TEXT CHECK (merge_commit_sha IS NULL OR length(merge_commit_sha) IN (40, 64)),
  delivery_id TEXT NOT NULL CHECK (length(delivery_id) BETWEEN 1 AND 128),
  recorded_at TEXT NOT NULL,
  PRIMARY KEY (run_id, pull_request_node_id, outcome, occurred_at),
  CHECK ((outcome = 'merged') = (merge_commit_sha IS NOT NULL))
) STRICT;
CREATE INDEX run_progress_events_opened_node ON run_progress_events(github_object_id, kind, source);

CREATE TRIGGER trace_pull_request_outcomes_opened_run BEFORE INSERT ON trace_pull_request_outcomes
WHEN NOT EXISTS (
  SELECT 1 FROM trace_runs run JOIN run_progress_events opened ON opened.run_id = run.id AND opened.github_user_id = run.github_user_id
  WHERE run.id = NEW.run_id AND run.github_user_id = NEW.github_user_id
    AND opened.kind = 'pull_request_opened' AND opened.source = 'agent' AND opened.github_object_id = NEW.pull_request_node_id
)
BEGIN SELECT RAISE(ABORT, 'a pull request outcome needs the author''s run that opened it'); END;
CREATE TRIGGER trace_pull_request_outcomes_no_update BEFORE UPDATE ON trace_pull_request_outcomes
BEGIN SELECT RAISE(ABORT, 'trace pull request outcomes are append-only'); END;
CREATE TRIGGER trace_pull_request_outcomes_no_delete BEFORE DELETE ON trace_pull_request_outcomes
BEGIN SELECT RAISE(ABORT, 'trace pull request outcomes are append-only'); END;
