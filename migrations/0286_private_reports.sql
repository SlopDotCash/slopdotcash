-- spec/backend/projects.md, "A repository that takes private reports has an unlisted record, and listing it runs every
-- creation check"; spec/security/privateReports.md, "Take private reports for a repository without listing it".
-- Listing an unlisted record is its own revision kind. The kind check of 0202 is widened by rebuilding the table.
CREATE TABLE project_revision_kinds_next (
  project_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  kind TEXT NOT NULL CHECK (kind IN ('Created', 'Activated', 'OwnerUpdate', 'RepositoryAppended', 'Removed', 'AdminHold', 'AdminDelist', 'AdminException', 'RestrictionRetirement', 'CommunityRestored', 'Placement', 'ConsentChanged', 'VaultRegistered', 'ListingOpened')),
  PRIMARY KEY (project_id, revision),
  FOREIGN KEY (project_id, revision) REFERENCES project_revisions(project_id, revision),
  CHECK ((kind = 'Created') = (revision = 1))
) STRICT;

INSERT INTO project_revision_kinds_next (project_id, revision, kind)
SELECT project_id, revision, kind FROM project_revision_kinds;

DROP TABLE project_revision_kinds;
ALTER TABLE project_revision_kinds_next RENAME TO project_revision_kinds;

CREATE TRIGGER project_revision_kinds_no_update BEFORE UPDATE ON project_revision_kinds
BEGIN SELECT RAISE(ABORT, 'project revision kind immutable'); END;
CREATE TRIGGER project_revision_kinds_no_delete BEFORE DELETE ON project_revision_kinds
BEGIN SELECT RAISE(ABORT, 'project revision kind permanent'); END;

-- The referrer is named when a project is listed, so the write that lists an unlisted record may record one.
DROP TRIGGER projects_referrer_immutable;
CREATE TRIGGER projects_referrer_immutable BEFORE UPDATE ON projects
WHEN (NEW.referrer_github_id IS NOT OLD.referrer_github_id OR NEW.referrer_github_login IS NOT OLD.referrer_github_login)
  AND NOT (OLD.referrer_github_id IS NULL AND OLD.referrer_github_login IS NULL
    AND NEW.referrer_github_id IS NOT NULL AND NEW.referrer_github_login IS NOT NULL
    AND json_extract(OLD.manifest, '$.listingTier') IS 'unlisted' AND json_extract(NEW.manifest, '$.listingTier') IS NOT 'unlisted')
BEGIN SELECT RAISE(ABORT, 'project referrer is immutable'); END;

-- An unlisted record is paused and holds no money, and a listed project never becomes unlisted.
CREATE TRIGGER projects_unlisted_insert BEFORE INSERT ON projects
WHEN json_extract(NEW.manifest, '$.listingTier') IS 'unlisted' AND (
  NEW.status IS NOT 'paused' OR json_extract(NEW.manifest, '$.status') IS NOT 'paused' OR NEW.referrer_github_id IS NOT NULL
  OR json_type(NEW.manifest, '$.escrow') IS NOT NULL OR json_type(NEW.manifest, '$.securityBounty') IS NOT NULL
  OR json_extract(NEW.manifest, '$.reward.paymentMode') IS NOT 'disabled' OR json_extract(NEW.manifest, '$.reward.committedMinor') IS NOT '0'
  OR json_extract(NEW.manifest, '$.reward.monthlyCapMinor') IS NOT '0' OR json_array_length(NEW.manifest, '$.funding.addresses') IS NOT 0)
BEGIN SELECT RAISE(ABORT, 'an unlisted record is paused and holds no money'); END;
CREATE TRIGGER projects_unlisted_update BEFORE UPDATE ON projects
WHEN json_extract(NEW.manifest, '$.listingTier') IS 'unlisted'
BEGIN SELECT RAISE(ABORT, 'an unlisted record changes only by being listed'); END;

CREATE TABLE private_report_switches (
  sequence INTEGER PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  repository_id TEXT NOT NULL CHECK (repository_id GLOB '[1-9]*'),
  enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
  actor_github_id TEXT NOT NULL CHECK (actor_github_id GLOB '[1-9]*'),
  actor_github_login TEXT NOT NULL CHECK (length(actor_github_login) BETWEEN 1 AND 39),
  changed_at TEXT NOT NULL
) STRICT;
CREATE INDEX private_report_switches_project ON private_report_switches(project_id, sequence);
CREATE INDEX private_report_switches_actor ON private_report_switches(actor_github_id, project_id);

CREATE TRIGGER private_report_switches_unlisted BEFORE INSERT ON private_report_switches
WHEN NOT EXISTS (SELECT 1 FROM projects WHERE id = NEW.project_id AND json_extract(manifest, '$.listingTier') = 'unlisted'
  AND CAST(json_extract(manifest, '$.authority.repositoryId') AS TEXT) = NEW.repository_id)
BEGIN SELECT RAISE(ABORT, 'private reports need the unlisted record of this repository'); END;
CREATE TRIGGER private_report_switches_no_update BEFORE UPDATE ON private_report_switches
BEGIN SELECT RAISE(ABORT, 'private report switch immutable'); END;
CREATE TRIGGER private_report_switches_no_delete BEFORE DELETE ON private_report_switches
BEGIN SELECT RAISE(ABORT, 'private report switch permanent'); END;

-- Five new reports a UTC day, counted in the write that stores the report.
CREATE TRIGGER security_intake_unlisted_limit BEFORE INSERT ON security_submission_intake
WHEN EXISTS (SELECT 1 FROM security_cases c JOIN projects p ON p.id = c.project_id WHERE c.id = NEW.case_id AND json_extract(p.manifest, '$.listingTier') = 'unlisted')
  AND (
    COALESCE((SELECT s.enabled FROM security_cases c JOIN private_report_switches s ON s.project_id = c.project_id WHERE c.id = NEW.case_id ORDER BY s.sequence DESC LIMIT 1), 0) = 0
    OR (SELECT count(*) FROM security_cases mine JOIN security_cases c ON c.project_id = mine.project_id JOIN security_submission_intake i ON i.case_id = c.id
      WHERE mine.id = NEW.case_id AND substr(i.received_at, 1, 10) = substr(NEW.received_at, 1, 10)) >= 5
  )
BEGIN SELECT RAISE(ABORT, 'private reports are closed or full for the day'); END;
