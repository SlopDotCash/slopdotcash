CREATE TABLE IF NOT EXISTS slopbot_dlq_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  queue_name TEXT NOT NULL,
  message_id TEXT NOT NULL,
  delivery_id TEXT NOT NULL,
  job_kind TEXT NOT NULL,
  job_json TEXT NOT NULL CHECK(json_valid(job_json)),
  reason TEXT NOT NULL,
  attempts INTEGER NOT NULL CHECK(attempts >= 0),
  dead_lettered_at TEXT NOT NULL,
  replayed_at TEXT,
  replay_count INTEGER NOT NULL DEFAULT 0 CHECK(replay_count >= 0),
  UNIQUE(queue_name, message_id)
) STRICT;

CREATE INDEX IF NOT EXISTS slopbot_dlq_jobs_pending
  ON slopbot_dlq_jobs(replayed_at, id DESC);
