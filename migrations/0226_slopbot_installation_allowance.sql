-- spec/slopbot/valueRequests.md, "A run claims for an installation only within its remaining GitHub allowance".
CREATE TABLE slopbot_installation_allowance (
 installation_id INTEGER PRIMARY KEY CHECK(installation_id > 0),
 observed_at TEXT NOT NULL,
 core_remaining INTEGER,
 graphql_remaining INTEGER,
 paused_until TEXT
) STRICT;

CREATE TABLE slopbot_installation_allowance_samples (
 installation_id INTEGER NOT NULL CHECK(installation_id > 0),
 observed_at TEXT NOT NULL,
 core_limit INTEGER NOT NULL,
 core_remaining INTEGER NOT NULL,
 core_reset_at TEXT NOT NULL,
 graphql_limit INTEGER NOT NULL,
 graphql_remaining INTEGER NOT NULL,
 graphql_reset_at TEXT NOT NULL,
 PRIMARY KEY (installation_id, observed_at)
) STRICT;

CREATE INDEX slopbot_installation_allowance_samples_time ON slopbot_installation_allowance_samples (observed_at);
