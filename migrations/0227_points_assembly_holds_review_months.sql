-- spec/points/window.md, "The snapshot lists every pull request held at assembly with the month it counts in, and the import stores the list with its batch".
CREATE TABLE points_assembly_holds_new (
 batch_digest TEXT NOT NULL,
 pull_request_id TEXT NOT NULL CHECK(length(pull_request_id) > 0),
 repository TEXT NOT NULL CHECK(length(repository) > 0),
 occurred_at TEXT NOT NULL CHECK(length(occurred_at) = 24 AND occurred_at LIKE '____-__-__T__:__:__.___Z'),
 PRIMARY KEY(batch_digest, pull_request_id, occurred_at)
) STRICT;
INSERT INTO points_assembly_holds_new(batch_digest, pull_request_id, repository, occurred_at)
 SELECT batch_digest, pull_request_id, repository, occurred_at FROM points_assembly_holds;
DROP TABLE points_assembly_holds;
ALTER TABLE points_assembly_holds_new RENAME TO points_assembly_holds;
CREATE TRIGGER points_assembly_holds_immutable BEFORE UPDATE ON points_assembly_holds
BEGIN SELECT RAISE(ABORT, 'points assembly holds are immutable'); END;
CREATE TRIGGER points_assembly_holds_kept BEFORE DELETE ON points_assembly_holds
BEGIN SELECT RAISE(ABORT, 'points assembly holds are immutable'); END;
