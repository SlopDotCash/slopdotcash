-- A personal read-only agent key for the MCP server (spec/contributor/agentKey.md).
-- A stock MCP client sends it as a bearer instead of the site cookie. Only the
-- SHA-256 of a key is kept. An account has at most one key in use; creating
-- another or revoking sets revoked_at. A key reads only its own account's
-- Points, earnings and claims through the MCP read tools, and writes nothing.
CREATE TABLE agent_keys (
 key_sha256 TEXT PRIMARY KEY CHECK (length(key_sha256) = 64),
 github_id TEXT NOT NULL,
 created_at TEXT NOT NULL,
 revoked_at TEXT,
 last_used_at TEXT
);
CREATE UNIQUE INDEX agent_key_in_use
 ON agent_keys(github_id) WHERE revoked_at IS NULL;
-- check_points reads one member's latest Points revisions by the record's
-- actor and month, and each closed month through the project's ledger. These
-- indexes answer both by month without scanning every revision; the latest
-- revision test already searches the UNIQUE(previous) index of 0008.
CREATE INDEX points_revisions_actor
 ON points_revisions(json_extract(payload, '$.award.actor.id'), json_extract(payload, '$.award.occurredAt'));
CREATE INDEX points_revisions_project_month
 ON points_revisions(json_extract(payload, '$.award.projectId'), json_extract(payload, '$.award.occurredAt'));
