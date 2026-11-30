-- spec/backend/wantedItems.md, "Only a current owner adds an item, to a repository the project lists, with a title and a description"; spec/backend/wantedItems.md, "An open item is finished once, as done or withdrawn, and then never changes"
CREATE TABLE wanted_items (
  project_id TEXT NOT NULL CHECK (length(project_id) BETWEEN 1 AND 48),
  number INTEGER NOT NULL CHECK (number > 0),
  repository TEXT NOT NULL CHECK (
    length(repository) BETWEEN 3 AND 201 AND repository GLOB '?*/?*' AND repository = lower(repository)
  ),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 8 AND 120),
  description TEXT NOT NULL CHECK (length(description) BETWEEN 1 AND 4000),
  state TEXT NOT NULL CHECK (state IN ('open', 'done', 'withdrawn')),
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL CHECK (created_by GLOB '[1-9]*' AND created_by NOT GLOB '*[^0-9]*'),
  finished_at TEXT,
  finished_by TEXT CHECK (finished_by IS NULL OR (finished_by GLOB '[1-9]*' AND finished_by NOT GLOB '*[^0-9]*')),
  CHECK ((state = 'open') = (finished_at IS NULL AND finished_by IS NULL)),
  PRIMARY KEY (project_id, number)
) STRICT;

CREATE INDEX wanted_items_open ON wanted_items(project_id, state, created_at);
CREATE INDEX wanted_items_repository ON wanted_items(repository, number);

CREATE TRIGGER wanted_items_identity_fixed
BEFORE UPDATE ON wanted_items
WHEN NEW.project_id IS NOT OLD.project_id
  OR NEW.number IS NOT OLD.number
  OR NEW.repository IS NOT OLD.repository
  OR NEW.title IS NOT OLD.title
  OR NEW.description IS NOT OLD.description
  OR NEW.created_at IS NOT OLD.created_at
  OR NEW.created_by IS NOT OLD.created_by
  OR OLD.state <> 'open'
BEGIN SELECT RAISE(ABORT, 'a wanted item changes only from open to finished'); END;

CREATE TRIGGER wanted_items_no_delete
BEFORE DELETE ON wanted_items
BEGIN SELECT RAISE(ABORT, 'wanted items are never deleted'); END;
