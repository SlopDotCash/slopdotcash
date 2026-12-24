-- spec/backend/slopbotEarlyAccess.md, "A signed-in member joins once per public repository, and joining turns nothing on"
CREATE TABLE slopbot_early_access (
  github_id TEXT NOT NULL CHECK (
    length(github_id) BETWEEN 1 AND 20 AND
    github_id GLOB '[1-9]*' AND
    github_id NOT GLOB '*[^0-9]*'
  ),
  repo_id TEXT NOT NULL CHECK (
    length(repo_id) BETWEEN 1 AND 20 AND
    repo_id GLOB '[1-9]*' AND
    repo_id NOT GLOB '*[^0-9]*'
  ),
  login TEXT NOT NULL CHECK (length(login) BETWEEN 1 AND 100),
  full_name TEXT NOT NULL CHECK (length(full_name) BETWEEN 3 AND 200),
  owns_repo INTEGER NOT NULL CHECK (owns_repo IN (0, 1)),
  source TEXT CHECK (source IS NULL OR length(source) BETWEEN 1 AND 32),
  created_at TEXT NOT NULL,
  PRIMARY KEY (github_id, repo_id)
) STRICT;
