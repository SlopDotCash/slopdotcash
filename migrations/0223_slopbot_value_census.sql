-- spec/slopbot/valueEvidence.md, "A complete census is shared for an hour after the source it serves was accepted".
CREATE TABLE slopbot_value_census (
 repository_node_id TEXT NOT NULL,
 start_at INTEGER NOT NULL,
 chunk INTEGER NOT NULL CHECK(chunk >= 0),
 chunks INTEGER NOT NULL CHECK(chunks > 0 AND chunk < chunks),
 current_name TEXT NOT NULL,
 collected_at INTEGER NOT NULL CHECK(collected_at > 0),
 body TEXT NOT NULL,
 PRIMARY KEY (repository_node_id, start_at, chunk)
) STRICT;
