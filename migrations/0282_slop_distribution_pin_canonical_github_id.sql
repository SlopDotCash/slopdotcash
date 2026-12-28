-- spec/settlement/slopDistribution.md, "A tree pins only finalized payable wallets, provisionally in dry run and for the distributor's lifetime once live"
CREATE TRIGGER slop_distribution_pins_canonical_github_id BEFORE INSERT ON slop_distribution_pins
WHEN NEW.github_id NOT GLOB '[1-9]*'
BEGIN SELECT RAISE(ABORT, 'a pin names one canonical GitHub account'); END;
CREATE TRIGGER slop_distribution_provisional_pins_canonical_github_id BEFORE INSERT ON slop_distribution_provisional_pins
WHEN NEW.github_id NOT GLOB '[1-9]*'
BEGIN SELECT RAISE(ABORT, 'a pin names one canonical GitHub account'); END;
