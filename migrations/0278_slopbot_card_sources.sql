ALTER TABLE card_repositories ADD COLUMN source TEXT CHECK (source IS NULL OR length(source) BETWEEN 1 AND 32);
