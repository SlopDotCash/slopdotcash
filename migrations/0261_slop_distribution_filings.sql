-- spec/fees/distributionFilings.md, "A month is filed once, in period order, only after it closed and its allocations froze, from December 2026"; spec/fees/distributionFilings.md, "An erroneous filing is corrected only by an owner's superseding filing with a public reason, never by rewriting it"; spec/fees/buybackDistribution.md, "The month's distribution places every unit once or carries it to the next month"
CREATE TABLE slop_distribution_closes (
  period TEXT PRIMARY KEY CHECK (length(period) = 7 AND period GLOB '[0-9][0-9][0-9][0-9]-[01][0-9]' AND period >= '2026-12'),
  share_base TEXT NOT NULL CHECK (length(share_base) BETWEEN 1 AND 78 AND share_base NOT GLOB '*[^0-9]*'),
  treasury_base TEXT NOT NULL CHECK (length(treasury_base) BETWEEN 1 AND 78 AND treasury_base NOT GLOB '*[^0-9]*'),
  observed_at TEXT NOT NULL
) STRICT;

CREATE TRIGGER slop_distribution_closes_no_update BEFORE UPDATE ON slop_distribution_closes
BEGIN SELECT RAISE(ABORT, 'a month close is immutable'); END;
CREATE TRIGGER slop_distribution_closes_no_delete BEFORE DELETE ON slop_distribution_closes
BEGIN SELECT RAISE(ABORT, 'a month close is immutable'); END;

CREATE TABLE slop_distribution_filings (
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
  UNIQUE (period, input_digest),
  CHECK ((kind = 'correction') = (reason IS NOT NULL)),
  CHECK ((kind = 'correction') = (actor_id IS NOT NULL))
) STRICT;

CREATE UNIQUE INDEX slop_distribution_filings_one_original ON slop_distribution_filings(period) WHERE kind = 'original';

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

CREATE TABLE slop_distribution_filing_entries (
  seq INTEGER NOT NULL REFERENCES slop_distribution_filings(seq),
  github_id TEXT NOT NULL CHECK (length(github_id) BETWEEN 1 AND 20 AND github_id GLOB '[1-9]*' AND github_id NOT GLOB '*[^0-9]*'),
  role TEXT NOT NULL CHECK (role IN ('contributor', 'maintainer')),
  project_id TEXT NOT NULL CHECK (length(project_id) BETWEEN 1 AND 200),
  amount_base TEXT NOT NULL CHECK (length(amount_base) BETWEEN 1 AND 78 AND amount_base GLOB '[1-9]*' AND amount_base NOT GLOB '*[^0-9]*'),
  PRIMARY KEY (seq, github_id, role, project_id)
) STRICT;

CREATE INDEX slop_distribution_filing_entries_member ON slop_distribution_filing_entries(github_id, seq);

CREATE TRIGGER slop_distribution_filing_entries_no_update BEFORE UPDATE ON slop_distribution_filing_entries
BEGIN SELECT RAISE(ABORT, 'a distribution filing is immutable'); END;
CREATE TRIGGER slop_distribution_filing_entries_no_delete BEFORE DELETE ON slop_distribution_filing_entries
BEGIN SELECT RAISE(ABORT, 'a distribution filing is immutable'); END;
