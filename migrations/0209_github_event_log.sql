-- spec/slopbot/eventLog.md, "A verified delivery for a public repository is recorded once, whatever its registration, and a failed record never changes the webhook's answer".
-- One row per verified webhook delivery for a public repository, kept so a
-- collection can tell which pull requests and issues changed. Rows are only
-- ever added; the delivery id makes a redelivery a no-op.
CREATE TABLE github_event_log (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 delivery_id TEXT NOT NULL UNIQUE,
 event TEXT NOT NULL,
 action TEXT NOT NULL,
 repository_node_id TEXT NOT NULL,
 repository TEXT NOT NULL,
 item_number INTEGER NOT NULL CHECK (item_number >= 0),
 node_ids TEXT NOT NULL,
 received_at TEXT NOT NULL
);
CREATE INDEX github_event_log_item ON github_event_log(repository, item_number);
