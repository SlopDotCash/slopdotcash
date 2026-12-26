-- spec/slopbot/cardDeposits.md, "A project can ask for cards only"
ALTER TABLE card_repositories ADD COLUMN deposits_off INTEGER NOT NULL DEFAULT 0 CHECK (deposits_off IN (0, 1));
