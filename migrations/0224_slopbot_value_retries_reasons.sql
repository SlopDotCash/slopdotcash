-- spec/slopbot/valueRequests.md, "Blocked and transient outcomes back off per pull request, final ones stop";
-- spec/slopbot/valueRequests.md, "A retry or incomplete source keeps one fixed reason code";
-- spec/slopbot/valueRequests.md, "A ten-minute claim needs a due row and no other live claim on the same pull request".
ALTER TABLE slopbot_value_processing ADD COLUMN retries INTEGER NOT NULL DEFAULT 0 CHECK(retries >= 0);
ALTER TABLE slopbot_value_processing ADD COLUMN reason TEXT;
CREATE INDEX slopbot_value_processing_waiting
 ON slopbot_value_processing(state, retry_at);
-- Claims left running by jobs that never recorded an outcome become due retries at their old lease end.
UPDATE slopbot_value_processing
 SET state = 'waiting', outcome = 'retry', retry_at = lease_until, unfinished_claims = 0, retries = 1, reason = 'claim-expired'
 WHERE state = 'running' AND lease_until <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now');
