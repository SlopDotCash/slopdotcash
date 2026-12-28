-- spec/slopbot/cardPages.md, "Every setup action needs write access now, and a waive counts before Slopbot has said so on GitHub"
CREATE TABLE card_setup_actions (
  github_id INTEGER NOT NULL CHECK (github_id > 0),
  acted_at INTEGER NOT NULL CHECK (acted_at >= 0)
) STRICT;

CREATE INDEX card_setup_actions_member ON card_setup_actions (github_id, acted_at);

CREATE INDEX card_setup_actions_acted_at ON card_setup_actions (acted_at);
