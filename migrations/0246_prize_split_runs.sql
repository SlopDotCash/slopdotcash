-- spec/settlement/prizePots.md, "A list is written only once the window is over and its data is complete".
CREATE TABLE prize_split_runs (
 pot_id TEXT PRIMARY KEY,
 outcome TEXT NOT NULL,
 round INTEGER,
 recipients INTEGER,
 cut INTEGER,
 checked_at TEXT NOT NULL
) STRICT;
