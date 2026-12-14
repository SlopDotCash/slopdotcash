-- spec/points/journal.md, "A batch records the collection mode that produced it, and payout readers take only strict batches".
ALTER TABLE points_batches ADD COLUMN collection_mode TEXT NOT NULL DEFAULT 'strict' CHECK (collection_mode IN ('strict','full','delta'));
DROP TRIGGER points_batch_no_replacement;
CREATE TRIGGER points_batch_no_replacement BEFORE INSERT ON points_batches
BEGIN
 SELECT RAISE(ABORT, 'completed points batch is immutable') WHERE EXISTS (
  SELECT 1 FROM points_batches b WHERE b.digest = NEW.digest AND (
   b.generated_at IS NOT NEW.generated_at OR b.coverage IS NOT NEW.coverage OR
   b.revision_count IS NOT NEW.revision_count OR b.collection_mode IS NOT NEW.collection_mode
  )
 );
END;
