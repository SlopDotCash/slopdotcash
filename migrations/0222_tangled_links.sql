-- spec/backend/tangledLink.md, "An account identifier links to at most one member and a member to at most one account";
-- spec/backend/tangledLink.md, "Only a signed-in member starts a link, and only that member's sign-in finishes it".
-- A link keeps the member's GitHub account and the verified atproto identifier, never a token. A link flow is keyed by the
-- SHA-256 of its state, names the member and the hash of the member session that started it, and seals only its PKCE
-- verifier and proof key.
CREATE TABLE tangled_links (
  github_id TEXT PRIMARY KEY,
  github_node_id TEXT NOT NULL,
  github_login TEXT NOT NULL,
  did TEXT NOT NULL UNIQUE,
  handle TEXT NOT NULL,
  linked_at TEXT NOT NULL
) STRICT;

CREATE TABLE tangled_link_flows (
  state_hash TEXT PRIMARY KEY CHECK (length(state_hash) = 64),
  browser_hash TEXT NOT NULL CHECK (length(browser_hash) = 64),
  sealed TEXT NOT NULL,
  did TEXT NOT NULL,
  data_server TEXT NOT NULL,
  issuer TEXT NOT NULL,
  handle TEXT NOT NULL,
  token_endpoint TEXT NOT NULL,
  auth_nonce TEXT,
  github_id TEXT NOT NULL,
  session_hash TEXT NOT NULL CHECK (length(session_hash) = 64),
  expires_at INTEGER NOT NULL
) STRICT;

CREATE INDEX tangled_link_flows_expiry ON tangled_link_flows(expires_at);
