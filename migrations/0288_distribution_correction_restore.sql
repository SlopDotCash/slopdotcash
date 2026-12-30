-- spec/fees/distributionFilings.md, "An erroneous filing is corrected only by an owner's superseding filing with a public reason, never by rewriting it"
-- A correction only needs a digest different from the filing it supersedes, so
-- correcting back to an earlier filing's inputs is legal; the table-wide
-- UNIQUE (period, input_digest) from 0261 blocked that restore. Rebuild
-- without it, preserving every row, index and immutability trigger. The
-- one-original partial index and the in-order/correct-filed triggers still
-- stop duplicate originals.
PRAGMA foreign_keys = OFF;
PRAGMA defer_foreign_keys = ON;
CREATE TABLE slop_distribution_filings_next (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  period TEXT NOT NULL REFERENCES slop_distribution_closes(period),
  kind TEXT NOT NULL CHECK (kind IN ('original', 'correction')),
  mode TEXT NOT NULL CHECK (mode IN ('dry_run', 'live')),
  share_base TEXT NOT NULL CHECK (length(share_base) BETWEEN 1 AND 78 AND share_base NOT GLOB '*[^0-9]*'),
  placed_before_base TEXT NOT NULL CHECK (length(placed_before_base) BETWEEN 1 AND 78 AND placed_before_base NOT GLOB '*[^0-9]*'),
  total_base TEXT NOT NULL CHECK (length(total_base) BETWEEN 1 AND 78 AND total_base NOT GLOB '*[^0-9]*'),
  placed_base TEXT NOT NULL CHECK (length(placed_base) BETWEEN 1 AND 78 AND placed_base NOT GLOB '*[^0-9]*'),
  carry_base TEXT NOT NULL CHECK (length(carry_base) BETWEEN 1 AND 78 AND carry_base NOT GLOB '*[^0-9]*'),
  input_digest TEXT NOT NULL CHECK (length(input_digest) = 64 AND input_digest NOT GLOB '*[^0-9a-f]*'),
  reason TEXT CHECK (reason IS NULL OR length(reason) BETWEEN 20 AND 500),
  actor_id TEXT CHECK (actor_id IS NULL OR (length(actor_id) BETWEEN 1 AND 20 AND actor_id GLOB '[1-9]*' AND actor_id NOT GLOB '*[^0-9]*')),
  body TEXT NOT NULL CHECK (json_valid(body) AND length(body) <= 4194304),
  body_sha256 TEXT NOT NULL CHECK (length(body_sha256) = 64 AND body_sha256 NOT GLOB '*[^0-9a-f]*'),
  filed_at TEXT NOT NULL,
  CHECK ((kind = 'correction') = (reason IS NOT NULL)),
  CHECK ((kind = 'correction') = (actor_id IS NOT NULL))
) STRICT;
INSERT INTO slop_distribution_filings_next (seq, period, kind, mode, share_base, placed_before_base, total_base, placed_base, carry_base, input_digest, reason, actor_id, body, body_sha256, filed_at)
SELECT seq, period, kind, mode, share_base, placed_before_base, total_base, placed_base, carry_base, input_digest, reason, actor_id, body, body_sha256, filed_at FROM slop_distribution_filings;
DROP TABLE slop_distribution_filings;
ALTER TABLE slop_distribution_filings_next RENAME TO slop_distribution_filings;
CREATE UNIQUE INDEX slop_distribution_filings_one_original ON slop_distribution_filings(period) WHERE kind = 'original';
CREATE INDEX slop_distribution_filings_period_digest ON slop_distribution_filings(period, input_digest);
CREATE TRIGGER slop_distribution_filings_in_order BEFORE INSERT ON slop_distribution_filings
WHEN NEW.kind = 'original' AND EXISTS (SELECT 1 FROM slop_distribution_filings WHERE kind = 'original' AND period >= NEW.period)
BEGIN SELECT RAISE(ABORT, 'months file once, in increasing period order'); END;
CREATE TRIGGER slop_distribution_filings_correct_filed BEFORE INSERT ON slop_distribution_filings
WHEN NEW.kind = 'correction' AND NOT EXISTS (SELECT 1 FROM slop_distribution_filings WHERE kind = 'original' AND period = NEW.period)
BEGIN SELECT RAISE(ABORT, 'a correction supersedes a filed month'); END;
CREATE TRIGGER slop_distribution_filings_no_update BEFORE UPDATE ON slop_distribution_filings
BEGIN SELECT RAISE(ABORT, 'a distribution filing is immutable'); END;
CREATE TRIGGER slop_distribution_filings_no_delete BEFORE DELETE ON slop_distribution_filings
BEGIN SELECT RAISE(ABORT, 'a distribution filing is immutable'); END;
PRAGMA foreign_keys = ON;
