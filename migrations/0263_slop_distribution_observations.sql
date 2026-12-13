-- spec/settlement/slopDistribution.md, "A tree pins only finalized payable wallets, provisionally in dry run and for the distributor's lifetime once live"; spec/settlement/slopDistribution.md, "The poster posts the newest live tree that fits the growth cap, only once no funding transfer for it is open"
CREATE TABLE slop_distribution_observations (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 kind TEXT NOT NULL CHECK(kind IN ('finalized','posting_paused')),
 block INTEGER CHECK(block IS NULL OR block > 0),
 paused INTEGER CHECK(paused IS NULL OR paused IN (0,1)),
 actor TEXT CHECK(actor IS NULL OR length(actor) BETWEEN 1 AND 40),
 recorded_at TEXT NOT NULL,
 CHECK((kind = 'finalized') = (block IS NOT NULL)),
 CHECK((kind = 'posting_paused') = (paused IS NOT NULL AND actor IS NOT NULL))
) STRICT;
CREATE TRIGGER slop_distribution_observations_forward BEFORE INSERT ON slop_distribution_observations
WHEN NEW.kind = 'finalized' AND NEW.block <= coalesce((SELECT max(block) FROM slop_distribution_observations WHERE kind = 'finalized'), 0)
BEGIN SELECT RAISE(ABORT, 'the observed finalized block only moves forward'); END;
CREATE TRIGGER slop_distribution_observations_no_update BEFORE UPDATE ON slop_distribution_observations BEGIN SELECT RAISE(ABORT, 'distribution observations are append-only'); END;
CREATE TRIGGER slop_distribution_observations_no_delete BEFORE DELETE ON slop_distribution_observations BEGIN SELECT RAISE(ABORT, 'distribution observations are append-only'); END;
