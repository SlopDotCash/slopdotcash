-- spec/fees/distributionFunding.md, "The mode is off, dry run or live; staging stays off and live needs the recorded binding and activation"
CREATE TABLE slop_distribution_config (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 event TEXT NOT NULL CHECK(event IN ('record_binding','record_watcher','record_activation','set_mode','select_staging')),
 value TEXT NOT NULL CHECK(length(value) <= 4096),
 recorded_at TEXT NOT NULL,
 CHECK(event <> 'set_mode' OR value IN ('off','dry_run','live'))
) STRICT;
CREATE TRIGGER slop_distribution_config_no_update BEFORE UPDATE ON slop_distribution_config BEGIN SELECT RAISE(ABORT, 'distribution configuration records are append-only'); END;
CREATE TRIGGER slop_distribution_config_no_delete BEFORE DELETE ON slop_distribution_config BEGIN SELECT RAISE(ABORT, 'distribution configuration records are append-only'); END;
