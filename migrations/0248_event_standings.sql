-- spec/points/window.md, "An external prize's event standing is stored once, after its deadline and on complete data, and never changes".
CREATE TABLE event_standings (
 project_id TEXT PRIMARY KEY,
 starts_at TEXT NOT NULL,
 deadline_at TEXT NOT NULL CHECK(deadline_at > starts_at),
 contributors TEXT NOT NULL CHECK(json_valid(contributors)),
 source_sha256 TEXT NOT NULL CHECK(length(source_sha256) = 64),
 stored_at TEXT NOT NULL CHECK(stored_at >= deadline_at)
) STRICT;
CREATE TRIGGER event_standings_immutable BEFORE UPDATE ON event_standings
BEGIN SELECT RAISE(ABORT, 'event standings are immutable'); END;
CREATE TRIGGER event_standings_kept BEFORE DELETE ON event_standings
BEGIN SELECT RAISE(ABORT, 'event standings are immutable'); END;
