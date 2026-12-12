-- spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1".
CREATE TABLE project_arrivals (
 project_id TEXT PRIMARY KEY,
 source TEXT NOT NULL CHECK(length(source) BETWEEN 1 AND 32),
 recorded_at TEXT NOT NULL
) STRICT;
