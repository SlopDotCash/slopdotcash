-- spec/backend/checkerOptIn.md, "The opt-in starts off and only its member changes it from a signed-in browser session"; spec/backend/checkerOptIn.md, "A member takes their chosen kinds only while opted in, and reads only their own opt-in"
CREATE TABLE checker_opt_in (
  github_id TEXT PRIMARY KEY CHECK (
    length(github_id) BETWEEN 1 AND 20 AND
    github_id GLOB '[1-9]*' AND
    github_id NOT GLOB '*[^0-9]*'
  ),
  opted_in INTEGER NOT NULL CHECK (opted_in IN (0, 1)),
  kinds_json TEXT NOT NULL CHECK (json_valid(kinds_json) AND json_type(kinds_json) = 'array'),
  changes INTEGER NOT NULL CHECK (changes >= 1),
  updated_at TEXT NOT NULL,
  CHECK ((opted_in = 1) = (json_array_length(kinds_json) > 0))
) STRICT;

CREATE TABLE checker_opt_in_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  github_id TEXT NOT NULL CHECK (
    length(github_id) BETWEEN 1 AND 20 AND
    github_id GLOB '[1-9]*' AND
    github_id NOT GLOB '*[^0-9]*'
  ),
  opted_in INTEGER NOT NULL CHECK (opted_in IN (0, 1)),
  kinds_json TEXT NOT NULL CHECK (json_valid(kinds_json) AND json_type(kinds_json) = 'array'),
  at TEXT NOT NULL
) STRICT;

CREATE INDEX checker_opt_in_events_member ON checker_opt_in_events(github_id, id);

CREATE TRIGGER checker_opt_in_events_no_update
BEFORE UPDATE ON checker_opt_in_events
BEGIN SELECT RAISE(ABORT, 'checker opt-in history is append-only'); END;

CREATE TRIGGER checker_opt_in_events_no_delete
BEFORE DELETE ON checker_opt_in_events
BEGIN SELECT RAISE(ABORT, 'checker opt-in history is append-only'); END;

CREATE TRIGGER checker_opt_in_kinds_insert
BEFORE INSERT ON checker_opt_in
  WHEN EXISTS (
    SELECT 1 FROM json_each(NEW.kinds_json)
    WHERE type != 'text' OR value NOT IN ('ChangeReview', 'ManualQa', 'DeviceTest', 'AccessibilityCheck', 'UsabilityWalkthrough')
  ) OR (SELECT count(*) FROM json_each(NEW.kinds_json)) != (SELECT count(DISTINCT value) FROM json_each(NEW.kinds_json))
BEGIN SELECT RAISE(ABORT, 'checker opt-in kinds must be distinct published kinds'); END;

CREATE TRIGGER checker_opt_in_kinds_update
BEFORE UPDATE OF kinds_json ON checker_opt_in
  WHEN EXISTS (
    SELECT 1 FROM json_each(NEW.kinds_json)
    WHERE type != 'text' OR value NOT IN ('ChangeReview', 'ManualQa', 'DeviceTest', 'AccessibilityCheck', 'UsabilityWalkthrough')
  ) OR (SELECT count(*) FROM json_each(NEW.kinds_json)) != (SELECT count(DISTINCT value) FROM json_each(NEW.kinds_json))
BEGIN SELECT RAISE(ABORT, 'checker opt-in kinds must be distinct published kinds'); END;

CREATE TRIGGER checker_opt_in_events_kinds_insert
BEFORE INSERT ON checker_opt_in_events
  WHEN EXISTS (
    SELECT 1 FROM json_each(NEW.kinds_json)
    WHERE type != 'text' OR value NOT IN ('ChangeReview', 'ManualQa', 'DeviceTest', 'AccessibilityCheck', 'UsabilityWalkthrough')
  ) OR (SELECT count(*) FROM json_each(NEW.kinds_json)) != (SELECT count(DISTINCT value) FROM json_each(NEW.kinds_json))
BEGIN SELECT RAISE(ABORT, 'checker opt-in kinds must be distinct published kinds'); END;
