-- spec/security/privateReports.md, "Take private reports for a repository without listing it".
-- 0286 meant an unlisted record to change only by being listed, but its update trigger
-- fired only when the new manifest still said 'unlisted': dropping listingTier (or
-- setting an unknown tier) in the same update that activates the record or adds money
-- fields escaped every unlisted constraint. Guard the old tier instead, and keep
-- refusing a listed project becoming unlisted.
DROP TRIGGER projects_unlisted_update;
CREATE TRIGGER projects_unlisted_update BEFORE UPDATE ON projects
WHEN (json_extract(OLD.manifest, '$.listingTier') IS 'unlisted'
    AND (json_extract(NEW.manifest, '$.listingTier') IS NULL
      OR json_extract(NEW.manifest, '$.listingTier') NOT IN ('featured', 'community', 'retired')))
  OR (json_extract(NEW.manifest, '$.listingTier') IS 'unlisted'
    AND json_extract(OLD.manifest, '$.listingTier') IS NOT 'unlisted')
BEGIN SELECT RAISE(ABORT, 'an unlisted record changes only by being listed'); END;
