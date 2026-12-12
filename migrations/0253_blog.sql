-- spec/backend/blog.md, "Story: Write, publish and edit a post"; spec/backend/blog.md, "Story: Schedule a post and hear when it is live"; spec/backend/blog.md, "Story: Upload a video or image to R2 and attach it"
CREATE TABLE blog_media (
  id TEXT PRIMARY KEY CHECK (length(id) = 32 AND id NOT GLOB '*[^0-9a-f]*'),
  kind TEXT NOT NULL CHECK (kind IN ('video', 'image')),
  content_type TEXT NOT NULL CHECK (
    content_type IN ('video/mp4', 'video/webm', 'image/png', 'image/jpeg', 'image/webp')
  ),
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
  width INTEGER NOT NULL CHECK (width BETWEEN 1 AND 10000),
  height INTEGER NOT NULL CHECK (height BETWEEN 1 AND 10000),
  part_count INTEGER NOT NULL CHECK (part_count BETWEEN 1 AND 64),
  object_key TEXT NOT NULL UNIQUE,
  upload_id TEXT NOT NULL,
  capability_sha256 TEXT CHECK (capability_sha256 IS NULL OR length(capability_sha256) = 64),
  status TEXT NOT NULL CHECK (status IN ('uploading', 'stored', 'abandoned')),
  post_id TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  stored_at TEXT,
  CHECK ((status = 'stored') = (stored_at IS NOT NULL)),
  CHECK (status = 'uploading' OR capability_sha256 IS NULL)
) STRICT;

CREATE UNIQUE INDEX blog_media_capability ON blog_media(capability_sha256) WHERE capability_sha256 IS NOT NULL;
CREATE UNIQUE INDEX blog_media_one_upload_per_post ON blog_media(post_id) WHERE status = 'uploading';

CREATE TABLE blog_media_parts (
  media_id TEXT NOT NULL REFERENCES blog_media(id),
  part_number INTEGER NOT NULL CHECK (part_number BETWEEN 1 AND 64),
  etag TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
  stored_at TEXT NOT NULL,
  PRIMARY KEY (media_id, part_number)
) STRICT;

CREATE TABLE blog_posts (
  id TEXT PRIMARY KEY CHECK (length(id) = 32 AND id NOT GLOB '*[^0-9a-f]*'),
  slug TEXT NOT NULL UNIQUE CHECK (
    length(slug) BETWEEN 3 AND 80 AND slug NOT GLOB '*[^a-z0-9-]*' AND slug != 'manage'
  ),
  title TEXT NOT NULL CHECK (length(title) <= 160),
  summary TEXT NOT NULL CHECK (length(summary) <= 300),
  author_name TEXT NOT NULL CHECK (length(author_name) BETWEEN 1 AND 80),
  body_json TEXT NOT NULL CHECK (json_valid(body_json) AND json_type(body_json) = 'array'),
  block_count INTEGER NOT NULL CHECK (block_count BETWEEN 0 AND 200),
  cover_media_id TEXT REFERENCES blog_media(id),
  video_media_id TEXT REFERENCES blog_media(id),
  status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'withdrawn')),
  ever_published INTEGER NOT NULL CHECK (ever_published IN (0, 1)),
  revision INTEGER NOT NULL CHECK (revision >= 1),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  published_at TEXT,
  notice_state TEXT NOT NULL DEFAULT 'none' CHECK (notice_state IN ('none', 'claimed', 'sent', 'failed')),
  notice_at TEXT,
  notice_sent INTEGER CHECK (notice_sent IS NULL OR notice_sent >= 0),
  CHECK (status = 'draft' OR ever_published = 1),
  CHECK (status != 'published' OR published_at IS NOT NULL),
  CHECK (published_at IS NULL OR ever_published = 1),
  CHECK ((notice_state = 'none') = (notice_at IS NULL)),
  CHECK ((notice_state IN ('sent', 'failed')) = (notice_sent IS NOT NULL)),
  CHECK (notice_state = 'none' OR published_at IS NOT NULL),
  CHECK (status != 'published' OR (length(title) > 0 AND length(summary) > 0 AND block_count > 0))
) STRICT;

CREATE INDEX blog_posts_published ON blog_posts(status, published_at);

CREATE TABLE blog_post_revisions (
  post_id TEXT NOT NULL REFERENCES blog_posts(id),
  slug TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision >= 1),
  status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'withdrawn')),
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  author_name TEXT NOT NULL,
  body_json TEXT NOT NULL,
  cover_media_id TEXT,
  video_media_id TEXT,
  published_at TEXT,
  edited_by TEXT NOT NULL,
  edited_at TEXT NOT NULL,
  PRIMARY KEY (post_id, revision)
) STRICT;

CREATE TRIGGER blog_post_revisions_append_only_update
BEFORE UPDATE ON blog_post_revisions
BEGIN
  SELECT RAISE(ABORT, 'blog_post_revisions is append-only');
END;

CREATE TRIGGER blog_post_revisions_append_only_delete
BEFORE DELETE ON blog_post_revisions
BEGIN
  SELECT RAISE(ABORT, 'blog_post_revisions is append-only');
END;

CREATE TRIGGER blog_posts_no_delete
BEFORE DELETE ON blog_posts
BEGIN
  SELECT RAISE(ABORT, 'blog posts are withdrawn, never deleted');
END;

CREATE TRIGGER blog_posts_notice_never_goes_back
BEFORE UPDATE OF notice_state ON blog_posts
WHEN NOT (
  NEW.notice_state = OLD.notice_state
  OR (OLD.notice_state = 'none' AND NEW.notice_state = 'claimed')
  OR (OLD.notice_state = 'claimed' AND NEW.notice_state IN ('sent', 'failed'))
)
BEGIN
  SELECT RAISE(ABORT, 'a post is announced once');
END;

CREATE TRIGGER blog_posts_published_slug_fixed
BEFORE UPDATE OF slug ON blog_posts
WHEN OLD.ever_published = 1 AND NEW.slug != OLD.slug
BEGIN
  SELECT RAISE(ABORT, 'a published post keeps its slug');
END;
