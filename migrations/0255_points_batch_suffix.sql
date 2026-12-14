-- spec/points/journal.md, "An import stages only the revisions after a stored batch whose revisions are an exact prefix of the journal".
ALTER TABLE points_batches ADD COLUMN extends_digest TEXT REFERENCES points_batches(digest);
DROP TRIGGER points_complete_batch;
CREATE TRIGGER points_complete_batch BEFORE INSERT ON points_batches
WHEN NEW.extends_digest IS NULL
BEGIN
 SELECT RAISE(ABORT, 'incomplete points upload') WHERE (SELECT COUNT(*) FROM points_staging WHERE batch_id=NEW.digest) != NEW.revision_count;
 SELECT RAISE(ABORT, 'divergent points batch') WHERE EXISTS (
   SELECT 1 FROM (
     SELECT id, ROW_NUMBER() OVER (ORDER BY rowid) - 1 AS sequence FROM points_revisions
   ) r LEFT JOIN points_staging s ON s.batch_id=NEW.digest AND s.sequence=r.sequence
   WHERE s.payload IS NULL OR json_extract(s.payload,'$.id') != r.id
 );
 SELECT RAISE(ABORT, 'conflicting points revision') WHERE EXISTS (
   SELECT 1 FROM points_staging s JOIN points_revisions r ON r.id=json_extract(s.payload,'$.id')
   WHERE s.batch_id=NEW.digest AND s.payload != r.payload
 );
 INSERT INTO points_revisions(id,source_key,previous,recorded_at,payload)
 SELECT json_extract(payload,'$.id'),json_extract(payload,'$.award.key'),json_extract(payload,'$.previous'),json_extract(payload,'$.recordedAt'),payload
 FROM points_staging WHERE batch_id=NEW.digest ORDER BY sequence
 ON CONFLICT(id) DO NOTHING;
 SELECT RAISE(ABORT, 'divergent points batch') WHERE NEW.revision_count != (SELECT COUNT(*) FROM points_revisions);
END;
CREATE TRIGGER points_extend_batch BEFORE INSERT ON points_batches
WHEN NEW.extends_digest IS NOT NULL
BEGIN
 SELECT RAISE(ABORT, 'points batch extends no complete batch') WHERE NOT EXISTS (
   SELECT 1 FROM points_batches b WHERE b.digest=NEW.extends_digest
   AND b.revision_count=(SELECT COUNT(*) FROM points_revisions) AND b.revision_count<=NEW.revision_count
 );
 SELECT RAISE(ABORT, 'incomplete points upload') WHERE (
   SELECT COUNT(*) FROM points_staging WHERE batch_id=NEW.digest
   AND sequence>=(SELECT revision_count FROM points_batches WHERE digest=NEW.extends_digest) AND sequence<NEW.revision_count
 ) != NEW.revision_count-(SELECT revision_count FROM points_batches WHERE digest=NEW.extends_digest);
 SELECT RAISE(ABORT, 'divergent points batch') WHERE EXISTS (
   SELECT 1 FROM points_staging s JOIN points_revisions r ON r.id=json_extract(s.payload,'$.id')
   WHERE s.batch_id=NEW.digest AND s.sequence>=(SELECT revision_count FROM points_batches WHERE digest=NEW.extends_digest) AND s.sequence<NEW.revision_count
 );
 INSERT INTO points_revisions(id,source_key,previous,recorded_at,payload)
 SELECT json_extract(payload,'$.id'),json_extract(payload,'$.award.key'),json_extract(payload,'$.previous'),json_extract(payload,'$.recordedAt'),payload
 FROM points_staging WHERE batch_id=NEW.digest
 AND sequence>=(SELECT revision_count FROM points_batches WHERE digest=NEW.extends_digest) AND sequence<NEW.revision_count
 ORDER BY sequence;
 SELECT RAISE(ABORT, 'divergent points batch') WHERE NEW.revision_count != (SELECT COUNT(*) FROM points_revisions);
END;
DROP TRIGGER points_batch_no_replacement;
CREATE TRIGGER points_batch_no_replacement BEFORE INSERT ON points_batches
BEGIN
 SELECT RAISE(ABORT, 'completed points batch is immutable') WHERE EXISTS (
  SELECT 1 FROM points_batches b WHERE b.digest = NEW.digest AND (
   b.generated_at IS NOT NEW.generated_at OR b.coverage IS NOT NEW.coverage OR
   b.revision_count IS NOT NEW.revision_count OR b.collection_mode IS NOT NEW.collection_mode OR
   b.extends_digest IS NOT NEW.extends_digest
  )
 );
END;
