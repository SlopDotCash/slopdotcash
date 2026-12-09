-- spec/settlement/prizePots.md, "Registration reads the creation at a finalized block and clears a mismatch back to draft".
ALTER TABLE prize_pots ADD COLUMN creation_sent_at INTEGER;
