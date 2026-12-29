-- spec/slopbot/cardGate.md, "The gate runs only on an enabled public repository with no Slop project"
ALTER TABLE card_repositories ADD COLUMN project_id TEXT CHECK (project_id IS NULL OR length(project_id) BETWEEN 1 AND 200);
-- spec/slopbot/cardDeposits.md, "A listed project's contributor may pay the deposit in SLOP at half the price"
ALTER TABLE card_deposits ADD COLUMN slop_micro INTEGER CHECK (slop_micro IS NULL OR slop_micro BETWEEN 1 AND 9007199254740991);
