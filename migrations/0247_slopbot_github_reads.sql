-- spec/slopbot/valueRequests.md, "A value job's GitHub read reuses a stored answer only when GitHub confirms it unchanged".
CREATE TABLE slopbot_github_reads (
 read_key TEXT PRIMARY KEY,
 etag TEXT,
 last_modified TEXT,
 link TEXT,
 content_type TEXT,
 body TEXT NOT NULL CHECK(length(CAST(body AS BLOB)) <= 262144),
 stored_at TEXT NOT NULL,
 used_at TEXT NOT NULL,
 CHECK(etag IS NOT NULL OR last_modified IS NOT NULL)
) STRICT;

CREATE INDEX slopbot_github_reads_used ON slopbot_github_reads (used_at);
