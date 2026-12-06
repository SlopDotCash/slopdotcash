-- spec/settlement/publicRecords.md, "A member is named on the earnings board only while their own saved choice is yes and their account is open and public"
CREATE TABLE earnings_board_names (
 github_user_id TEXT PRIMARY KEY CHECK(github_user_id GLOB '[1-9]*' AND github_user_id NOT GLOB '*[^0-9]*' AND length(github_user_id) <= 16),
 shown INTEGER NOT NULL CHECK(shown IN (0, 1)),
 saved_at TEXT NOT NULL
) STRICT;
CREATE TRIGGER earnings_board_names_closed AFTER UPDATE OF closed_at ON points_members
WHEN NEW.closed_at IS NOT NULL
BEGIN UPDATE earnings_board_names SET shown = 0, saved_at = NEW.closed_at WHERE github_user_id = NEW.github_id; END;
