-- spec/backend/blueskyReply.md, "A sign-in flow lives ten minutes and only the browser that started it finishes it";
-- spec/backend/blueskyReply.md, "A session lives at most fourteen days and ends at sign-out or a refused refresh".
-- A flow is keyed by the SHA-256 of its state and a session by the SHA-256 of its cookie. The sealed columns hold
-- AES-GCM ciphertext only: the flow's PKCE verifier and proof key, and the session's tokens and proof key.
CREATE TABLE bluesky_flows (
  state_hash TEXT PRIMARY KEY CHECK (length(state_hash) = 64),
  browser_hash TEXT NOT NULL CHECK (length(browser_hash) = 64),
  sealed TEXT NOT NULL,
  token_endpoint TEXT NOT NULL,
  auth_nonce TEXT,
  return_to TEXT NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT;

CREATE INDEX bluesky_flows_expiry ON bluesky_flows(expires_at);

CREATE TABLE bluesky_sessions (
  token_hash TEXT PRIMARY KEY CHECK (length(token_hash) = 64),
  did TEXT NOT NULL,
  handle TEXT NOT NULL,
  data_server TEXT NOT NULL,
  token_endpoint TEXT NOT NULL,
  sealed TEXT NOT NULL,
  access_ends_at INTEGER NOT NULL,
  auth_nonce TEXT,
  data_nonce TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  refresh_claimed_until INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK (expires_at > created_at)
) STRICT;

CREATE INDEX bluesky_sessions_expiry ON bluesky_sessions(expires_at);
