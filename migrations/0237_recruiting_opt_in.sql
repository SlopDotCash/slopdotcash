-- spec/backend/recruitingOptIn.md, "Recruiting opt-in starts off by default and never exposes a member's email"; spec/backend/recruitingOptIn.md, "Introductions reach only opted-in open contributors through Slop Inbox with zero emails"
CREATE TABLE recruiting_opt_in (
  github_id TEXT PRIMARY KEY CHECK (
    length(github_id) BETWEEN 1 AND 20 AND
    github_id GLOB '[1-9]*' AND
    github_id NOT GLOB '*[^0-9]*'
  ),
  opted_in INTEGER NOT NULL DEFAULT 0 CHECK (opted_in IN (0, 1)),
  languages_json TEXT NOT NULL DEFAULT '[]',
  projects_json TEXT NOT NULL DEFAULT '[]',
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 160),
  opted_in_at TEXT,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX recruiting_opt_in_active ON recruiting_opt_in(opted_in, updated_at DESC);

CREATE TABLE recruiting_opt_in_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  github_id TEXT NOT NULL CHECK (
    length(github_id) BETWEEN 1 AND 20 AND
    github_id GLOB '[1-9]*' AND
    github_id NOT GLOB '*[^0-9]*'
  ),
  opted_in INTEGER NOT NULL CHECK (opted_in IN (0, 1)),
  languages_json TEXT NOT NULL DEFAULT '[]',
  projects_json TEXT NOT NULL DEFAULT '[]',
  at TEXT NOT NULL
) STRICT;

CREATE INDEX recruiting_opt_in_events_member ON recruiting_opt_in_events(github_id, id);

CREATE TRIGGER recruiting_opt_in_events_no_update
BEFORE UPDATE ON recruiting_opt_in_events
BEGIN SELECT RAISE(ABORT, 'recruiting opt-in history is append-only'); END;

CREATE TRIGGER recruiting_opt_in_events_no_delete
BEFORE DELETE ON recruiting_opt_in_events
BEGIN SELECT RAISE(ABORT, 'recruiting opt-in history is append-only'); END;

CREATE TABLE recruiting_introductions (
  id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 8 AND 80),
  requester_github_id TEXT NOT NULL CHECK (
    length(requester_github_id) BETWEEN 1 AND 20 AND
    requester_github_id GLOB '[1-9]*' AND
    requester_github_id NOT GLOB '*[^0-9]*'
  ),
  requester_login TEXT NOT NULL CHECK (length(requester_login) BETWEEN 1 AND 39),
  target_github_id TEXT NOT NULL CHECK (
    length(target_github_id) BETWEEN 1 AND 20 AND
    target_github_id GLOB '[1-9]*' AND
    target_github_id NOT GLOB '*[^0-9]*'
  ),
  target_login TEXT NOT NULL CHECK (length(target_login) BETWEEN 1 AND 39),
  company TEXT NOT NULL CHECK (length(company) BETWEEN 2 AND 100),
  role_title TEXT NOT NULL CHECK (length(role_title) BETWEEN 2 AND 100),
  message TEXT NOT NULL CHECK (length(message) BETWEEN 10 AND 1000),
  project_id TEXT CHECK (project_id IS NULL OR length(project_id) BETWEEN 1 AND 48),
  event_key TEXT NOT NULL UNIQUE CHECK (event_key GLOB 'recruiting-intro:*'),
  created_at TEXT NOT NULL,
  CHECK (requester_github_id <> target_github_id)
) STRICT;

CREATE INDEX recruiting_introductions_pair
  ON recruiting_introductions(requester_github_id, target_github_id, created_at DESC);
CREATE INDEX recruiting_introductions_requester
  ON recruiting_introductions(requester_github_id, created_at DESC);

CREATE TRIGGER recruiting_introductions_no_update
BEFORE UPDATE ON recruiting_introductions
BEGIN SELECT RAISE(ABORT, 'recruiting introductions are append-only'); END;

CREATE TRIGGER recruiting_introductions_no_delete
BEFORE DELETE ON recruiting_introductions
BEGIN SELECT RAISE(ABORT, 'recruiting introductions are append-only'); END;

-- Recruiting introductions are strictly Slop Inbox only and must NEVER enqueue activity emails.
DROP TRIGGER activity_notification_enqueue;
CREATE TRIGGER activity_notification_enqueue AFTER INSERT ON notifications
WHEN NEW.kind NOT IN ('security_case', 'security_report_received')
  AND NEW.event_key NOT GLOB 'recruiting-intro:*'
  AND (NEW.kind = 'wallet_changed' OR EXISTS (
    SELECT 1 FROM notification_email_preferences WHERE github_id=NEW.recipient_github_id AND enabled=1
  ))
BEGIN
  INSERT INTO activity_notification_outbox(event_key,recipient_github_id,essential,destination_version,next_attempt_at,created_at,updated_at)
  VALUES(NEW.event_key,NEW.recipient_github_id,CASE NEW.kind WHEN 'wallet_changed' THEN 1 ELSE 0 END,
    (SELECT destination_version FROM notification_email_preferences WHERE github_id=NEW.recipient_github_id AND enabled=1),
    NEW.created_at,NEW.created_at,NEW.created_at)
  ON CONFLICT(event_key,recipient_github_id,template_version) DO NOTHING;
END;
