-- spec/backend/blueskyReply.md, "A token is kept only for the account the sign-in started for and from the issuer that account's data server still names".
-- A flow now keeps the account found at the start: its identifier, data server, authorization server and handle. Flows live
-- ten minutes, so the table is rebuilt empty. A session keeps its authorization server; every session made before this was
-- signed in at bsky.social.
DROP TABLE bluesky_flows;

CREATE TABLE bluesky_flows (
  state_hash TEXT PRIMARY KEY CHECK (length(state_hash) = 64),
  browser_hash TEXT NOT NULL CHECK (length(browser_hash) = 64),
  sealed TEXT NOT NULL,
  did TEXT NOT NULL,
  data_server TEXT NOT NULL,
  issuer TEXT NOT NULL,
  handle TEXT NOT NULL,
  token_endpoint TEXT NOT NULL,
  auth_nonce TEXT,
  return_to TEXT NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT;

CREATE INDEX bluesky_flows_expiry ON bluesky_flows(expires_at);

ALTER TABLE bluesky_sessions ADD COLUMN issuer TEXT NOT NULL DEFAULT 'https://bsky.social';
