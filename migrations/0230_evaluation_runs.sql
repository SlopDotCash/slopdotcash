-- spec/contributor/evaluationRun.md, "A run records its evaluation mark once, with the revision that accepted it"
CREATE TABLE evaluation_runs (
  run_id TEXT PRIMARY KEY REFERENCES trace_runs(id),
  github_user_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  project_revision INTEGER NOT NULL CHECK (project_revision > 0),
  created_at TEXT NOT NULL
) STRICT;

CREATE TRIGGER evaluation_runs_own_run BEFORE INSERT ON evaluation_runs
WHEN NOT EXISTS (
  SELECT 1 FROM trace_runs run
  WHERE run.id = NEW.run_id AND run.github_user_id = NEW.github_user_id AND run.project_id = NEW.project_id
)
BEGIN SELECT RAISE(ABORT, 'an evaluation mark needs its own run and project'); END;
CREATE TRIGGER evaluation_runs_project_accepts BEFORE INSERT ON evaluation_runs
WHEN NOT EXISTS (
  SELECT 1 FROM projects project
  WHERE project.id = NEW.project_id AND project.revision = NEW.project_revision
    AND json_type(project.manifest, '$.slopbot.evaluationRuns') = 'true'
)
BEGIN SELECT RAISE(ABORT, 'the current project revision does not accept evaluation runs'); END;
CREATE TRIGGER evaluation_runs_no_update BEFORE UPDATE ON evaluation_runs
BEGIN SELECT RAISE(ABORT, 'evaluation runs are append-only'); END;
CREATE TRIGGER evaluation_runs_no_delete BEFORE DELETE ON evaluation_runs
BEGIN SELECT RAISE(ABORT, 'evaluation runs are append-only'); END;
